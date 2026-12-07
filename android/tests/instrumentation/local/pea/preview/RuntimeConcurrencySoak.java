package local.pea.preview;

import android.app.*;
import android.content.Context;
import android.os.*;
import java.nio.*;
import java.util.UUID;
import java.util.concurrent.*;
import org.json.*;
import static local.pea.preview.RuntimePilotSmoke.*;
import static local.pea.preview.RuntimeSchedulerSmoke.*;

/** Isolated, synthetic sustained mixed workload; no external feed fetches. */
final class RuntimeConcurrencySoak {
    private static byte[] waveform(){
        ByteBuffer b=ByteBuffer.allocate(44+16000*4).order(ByteOrder.LITTLE_ENDIAN);
        b.put(new byte[]{'R','I','F','F'}).putInt(b.capacity()-8).put(new byte[]{'W','A','V','E','f','m','t',' '})
            .putInt(16).putShort((short)1).putShort((short)2).putInt(8000).putInt(32000).putShort((short)4)
            .putShort((short)16).put(new byte[]{'d','a','t','a'}).putInt(16000*4);
        for(int i=0;i<16000;i++){short v=(short)(12000*Math.sin(i*Math.PI/8));b.putShort(v).putShort((short)-v);}
        return b.array();
    }
    private static JSONObject ok(Response r,String label)throws Exception{
        if(r.code!=200)throw new AssertionError(label+" HTTP "+r.code);
        return new JSONObject(r.text);
    }
    static void run(Instrumentation test,int rounds,int group,boolean osJobs){
        Bundle report=new Bundle();Context app=test.getTargetContext();
        if(!BuildConfig.RUNTIME_RETIRE||!app.getPackageName().endsWith(".runtimepilot")||rounds<10||rounds>200||group<10||group>rounds||rounds%group!=0){
            report.putString("failure","Not isolated retirement pilot");test.finish(Activity.RESULT_CANCELED,report);return;
        }
        ExecutorService pool=Executors.newFixedThreadPool(4);
        long started=SystemClock.elapsedRealtime();
        try{
            byte[] wave=waveform();
            String id=UUID.randomUUID().toString();
            int previousPid=0,retired=0,revision=0;
            String previousToken=null;
            long min=Long.MAX_VALUE,max=0,last=0;
            int osCompleted=0;
            // Each group keeps a runtime warm across repeated lease cycles.
            // Retire between groups; require all revisions across fresh PIDs.
            for(int i=0;i<rounds;i++){
                final int round=i+1,expected=revision;
                final JSONObject payload=new JSONObject().put("id",id).put("revision",revision).put("title","Soak "+round)
                    .put("blocks",new JSONArray().put(new JSONObject().put("type","text").put("runs",
                    new JSONArray().put(new JSONObject().put("text","Synthetic revision "+round).put("marks",new JSONArray())))));
                try(RuntimeClient client=new RuntimeClient(app)){
                    String token=client.start(true,false);
                    int pid=client.pidForTest();
                    if(i%group==0){
                        if(pid==previousPid)throw new AssertionError("Expected new backend after retirement");
                        if(i>0&&request("GET","/api/device/status",null,previousToken,null).code!=403)
                            throw new AssertionError("Old authentication reused");
                        previousPid=pid;
                    }
                    previousToken=token;
                    if(osJobs&&i==0)
                        ok(request("POST","/api/rss/preferences",new JSONObject().put("background",15).put("wifi_only",0).put("charging_only",0),token,null),"Schedule RSS");
                    final boolean realJob=osJobs&&round%10==5;
                    // Parallel revisioned write, native FFmpeg, RSS reads
                    // and a temporary scheduler lease (pre-cancel every other run).
                    CountDownLatch gate=new CountDownLatch(1);
                    Future<Integer> save=pool.submit(()->{gate.await();return ok(request("POST","/api/planner/save",payload,token,null),"Notes save").getInt("revision");});
                    Future<?> media=pool.submit(()->{gate.await();JSONObject result=ok(requestBytes("POST","/api/media/waveform",wave,"application/octet-stream",token,null),"FFmpeg");
                        if(result.getInt("frames")!=16000||result.getJSONArray("bins").length()!=960)throw new AssertionError("Waveform contract");return null;});
                    Future<?> rss=pool.submit(()->{gate.await();ok(request("GET","/api/rss/state",null,token,null),"RSS state");return null;});
                    Future<?> scheduler=pool.submit(()->{
                        gate.await();
                        try(RuntimeClient job=new RuntimeClient(app)){
                            if(realJob){
                                int completed=RssJob.completedForTest;
                                try(ParcelFileDescriptor fd=test.getUiAutomation().executeShellCommand("cmd jobscheduler run -f "+app.getPackageName()+" 5201");
                                    java.io.InputStream in=new ParcelFileDescriptor.AutoCloseInputStream(fd)){
                                    byte[] buf=new byte[512];while(in.read(buf)!=-1){}
                                }
                                waitFor(()->RssJob.completedForTest>completed,"Real JobScheduler completion under mixed load",20000);
                                if(RssJob.retryForTest)throw new AssertionError("Unexpected empty-feed job retry");
                            }else{
                                RssJob.Run run=new RssJob.Run();
                                if(round%2==0)run.cancel();
                                if(job.refresh(run)!=(round%2==0))throw new AssertionError("RSS retry result");
                            }
                            job.reminders();
                        }
                        return null;
                    });
                    gate.countDown();
                    revision=save.get(30,TimeUnit.SECONDS);
                    if(revision!=expected+1)throw new AssertionError("Revision mismatch");
                    media.get(30,TimeUnit.SECONDS);rss.get(30,TimeUnit.SECONDS);scheduler.get(30,TimeUnit.SECONDS);
                    if(realJob)osCompleted++;
                    JSONObject stored=ok(request("POST","/api/planner/get",new JSONObject().put("id",id),token,null),"Notes read");
                    if(stored.getInt("revision")!=round||!stored.getString("title").equals("Soak "+round))throw new AssertionError("Lost committed write");
                    if(client.nativeWorkerBusyForTest())throw new AssertionError("Native worker lock leaked");
                    if(i%10==9){
                        last=pss(test,android.os.Process.myPid())+pss(test,pid);
                        min=Math.min(min,last);max=Math.max(max,last);
                        Bundle step=new Bundle();step.putInt("completed_rounds",round);step.putLong("combined_headless_pss_kib",last);test.sendStatus(1,step);
                    }
                }
                if(i%group==group-1){retire(app);retired++;}
                else SystemClock.sleep(40);
            }
            try(RuntimeClient client=new RuntimeClient(app)){
                String token=client.start(false,false);
                JSONObject stored=ok(request("POST","/api/planner/get",new JSONObject().put("id",id),token,null),"Final read");
                if(stored.getInt("revision")!=rounds)throw new AssertionError("Final revision lost");
                ok(request("POST","/api/planner/delete",new JSONObject().put("id",id),token,null),"Fixture cleanup");
                if(osJobs)ok(request("POST","/api/rss/preferences",new JSONObject().put("background",0),token,null),"RSS fixture cleanup");
            }
            retire(app);
            report.putInt("mixed_rounds",rounds);report.putInt("verified_committed_revisions",revision);
            report.putInt("lease_cycles_per_runtime",group);report.putInt("real_job_scheduler_runs",osCompleted);
            report.putInt("actual_runtime_retirements",retired+1);
            report.putLong("sample_pss_min_kib",min);report.putLong("sample_pss_max_kib",max);
            report.putLong("sample_pss_final_kib",last);report.putLong("elapsed_ms",SystemClock.elapsedRealtime()-started);
            report.putString("concurrent_notes_rss_scheduler_ffmpeg","PASS");
            if(com.chaquo.python.Python.isStarted())throw new AssertionError("Native process Python loaded");
            test.finish(Activity.RESULT_OK,report);
        }catch(Throwable failure){report.putString("failure",failure.toString());test.finish(Activity.RESULT_CANCELED,report);}
        finally{pool.shutdownNow();}
    }
}
