package local.pea.preview;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.os.*;
import java.net.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import org.json.*;
import java.util.UUID;

/** Run only against the isolated test package and synthetic databases. */
final class RuntimePilotSmoke {
    static void run(Instrumentation test){
        Bundle report=new Bundle();
        Context context=test.getTargetContext();
        if(!BuildConfig.RUNTIME_PILOT||!context.getPackageName().endsWith(".runtimepilot")){
            report.putString("failure","Not an isolated pilot package");test.finish(Activity.RESULT_CANCELED,report);return;
        }
        try(RuntimeClient client=new RuntimeClient(context)){
            String token=client.start(true,false);
            if(request("GET","/",null,null,null).code!=403||
               request("GET","/",null,"0000000000000000000000000000000000000000000000000000000000000000",null).code!=403||
               request("GET","/",null,token,"cross-site").code!=403)
                throw new AssertionError("Authentication boundary");
            for(String route:new String[]{"/","/settings/","/planner/","/rss/","/media/","/device/","/tools/","/codes/","/nfc/","/games/"}){
                if(request("GET",route,null,token,null).code!=200)throw new AssertionError("Route "+route);
            }
            report.putString("private_http_and_all_routes","PASS");
            if(!"--".equals(client.loadedBackendsForTest()))throw new AssertionError("Cold catalog initialized database modules");
            if(request("GET","/api/device/status",null,token,null).code!=200||!"--".equals(client.loadedBackendsForTest()))
                throw new AssertionError("Device initialized unrelated backends");
            report.putString("lazy_backend_catalog_and_device","PASS");
            String id=UUID.randomUUID().toString();
            JSONObject block=new JSONObject().put("type","text").put("runs",new JSONArray().put(new JSONObject().put("text","Runtime pilot fixture").put("marks",new JSONArray())));
            JSONObject note=new JSONObject().put("id",id).put("revision",0).put("title","Runtime pilot fixture").put("blocks",new JSONArray().put(block));
            if(request("POST","/api/planner/save",note,token,null).code!=200)throw new AssertionError("Note save");
            Response loaded=request("POST","/api/planner/get",new JSONObject().put("id",id),token,null);
            if(loaded.code!=200||!new JSONObject(loaded.text).getString("title").equals("Runtime pilot fixture"))throw new AssertionError("Note get");
            if(request("POST","/api/planner/delete",new JSONObject().put("id",id),token,null).code!=200)throw new AssertionError("Note delete");
            report.putString("notes_transaction_contract","PASS");
            if(request("GET","/api/rss/state",null,token,null).code!=200||request("GET","/api/device/status",null,token,null).code!=200)
                throw new AssertionError("RSS/Device contract");
            client.restore();client.reminders();client.alerts();
            report.putString("scheduler_control_calls","PASS");
            JSONObject live=new JSONObject().put("token","00000000000000000000000000000000");
            Response rejected=request("POST","/api/planner/live_start",live,token,null);
            if(rejected.code!=400||!rejected.text.contains("foreground Notes editor"))throw new AssertionError("Foreground gate");
            client.state(true,true);
            long epoch=client.recordingEpochForTest();
            if(epoch<=0)throw new AssertionError("Recording epoch not propagated");
            long stale=RuntimeClient.nextStateSequence();
            long revoked=RuntimeClient.nextStateSequence();
            client.stateAt(revoked,false,false);
            if(client.recordingEpochForTest()!=0)throw new AssertionError("Recording epoch not revoked");
            // Simulate delayed startup/foreground messages arriving after pause.
            client.startAt(stale,true,true);
            if(client.recordingEpochForTest()!=0)throw new AssertionError("Stale startup reactivated recording");
            client.stateAt(revoked,true,true);
            if(client.recordingEpochForTest()!=0)throw new AssertionError("Duplicate sequence reactivated recording");
            client.state(true,true);
            if(client.recordingEpochForTest()<=epoch)throw new AssertionError("New recording epoch not propagated");
            client.state(false,false);
            if(client.recordingEpochForTest()!=0)throw new AssertionError("Final revocation failed");
            report.putString("ordered_foreground_recording_gate","PASS");
            report.putString("foreground_recording_gate","PASS");
            long oldDrain=RuntimeClient.nextStateSequence();
            if(!client.start(true,false).equals(token))throw new AssertionError("Session changed");
            if(client.drain(oldDrain))throw new AssertionError("Stale drain accepted");
            if(request("GET","/",null,token,null).code!=200)throw new AssertionError("Stale drain paused HTTP");
            long freshDrain=RuntimeClient.nextStateSequence();
            long until=SystemClock.elapsedRealtime()+5000;
            while(!client.drain(freshDrain)){
                if(SystemClock.elapsedRealtime()>=until)throw new AssertionError("Idle drain failed");
                SystemClock.sleep(100);
            }
            if(request("GET","/",null,token,null).code!=503)throw new AssertionError("Paused admission");
            if(!client.start(true,false).equals(token)||request("GET","/",null,token,null).code!=200)throw new AssertionError("Warm resume");
            report.putString("ordered_idle_drain_and_resume","PASS");
            report.putString("worker_pid",String.valueOf(client.pidForTest()));
            if(client.pidForTest()==android.os.Process.myPid())throw new AssertionError("Runtime not isolated");
            report.putString("separate_process","PASS");
            report.putString("foreground_python_started",String.valueOf(com.chaquo.python.Python.isStarted()));
            // Actual bundled FFmpeg on the guarded subprocess path.
            java.nio.ByteBuffer wav=java.nio.ByteBuffer.allocate(44+16000*4).order(java.nio.ByteOrder.LITTLE_ENDIAN);
            wav.put(new byte[]{'R','I','F','F'}).putInt(wav.capacity()-8).put(new byte[]{'W','A','V','E','f','m','t',' '})
                .putInt(16).putShort((short)1).putShort((short)2).putInt(8000).putInt(32000).putShort((short)4)
                .putShort((short)16).put(new byte[]{'d','a','t','a'}).putInt(16000*4);
            for(int i=0;i<16000;i++){short v=(short)Math.round((i<8000?3000:24000)*Math.sin(i*Math.PI/8));wav.putShort(v).putShort((short)-v);}
            Response wave=requestBytes("POST","/api/media/waveform",wav.array(),"application/octet-stream",token,null);
            if(wave.code!=200)throw new AssertionError("Guarded FFmpeg waveform HTTP "+wave.code);
            JSONObject waveform=new JSONObject(wave.text);
            if(waveform.getInt("frames")!=16000||waveform.getInt("rate")!=8000||waveform.getJSONArray("bins").length()!=960)throw new AssertionError("Guarded FFmpeg contract");
            report.putString("guarded_native_ffmpeg","PASS");

            // Retain a committed synthetic note and a scratch marker across
            // an actual unexpected backend death with a real live worker.
            // Deleted note IDs are tombstoned; use a distinct new fixture.
            id=UUID.randomUUID().toString();
            note.put("id",id);
            if(request("POST","/api/planner/save",note,token,null).code!=200)throw new AssertionError("Recovery note save");
            File marker=new File(new File(context.getFilesDir(),"pea-transient-jobs"),"interrupted-guard-fixture");
            try(FileOutputStream file=new FileOutputStream(marker)){file.write(1);}
            client.state(true,true);
            String liveToken=UUID.randomUUID().toString().replace("-","");
            JSONObject start=new JSONObject().put("token",liveToken);
            Response started=request("POST","/api/planner/live_start",start,token,null);
            if(started.code!=200)throw new AssertionError("Guarded Whisper start HTTP "+started.code);
            JSONObject push=new JSONObject().put("token",liveToken).put("pcm",android.util.Base64.encodeToString(new byte[64000],android.util.Base64.NO_WRAP));
            Response pushed=request("POST","/api/planner/live_push",push,token,null);
            if(pushed.code!=200||!new JSONObject(pushed.text).getString("text").isEmpty())throw new AssertionError("Guarded Whisper silence HTTP "+pushed.code);
            int child=client.nativeWorkerPidForTest(),oldBackend=client.pidForTest();
            if(child<=1||child==oldBackend||!client.nativeWorkerBusyForTest())throw new AssertionError("Live worker lock not held");
            if(client.drain(RuntimeClient.nextStateSequence()))throw new AssertionError("Drained with live worker");
            report.putString("guarded_whisper_live_and_drain","PASS");
            android.os.Process.killProcess(oldBackend);
            client.close();
            // The new runtime waits for the inherited scratch lock before
            // removing abandoned temporary files and serving requests.
            SystemClock.sleep(500);
            try(RuntimeClient replacement=new RuntimeClient(context)){
                String fresh=replacement.start(true,false);
                if(fresh.equals(token)||replacement.pidForTest()==oldBackend)throw new AssertionError("Backend did not restart");
                if(replacement.nativeWorkerBusyForTest()||marker.exists())throw new AssertionError("Old native worker/scratch not reclaimed");
                long deadline=SystemClock.elapsedRealtime()+5000;
                while(workerRunning(child)&&SystemClock.elapsedRealtime()<deadline)SystemClock.sleep(50);
                if(workerRunning(child))throw new AssertionError("Native child survived backend death");
                if(request("GET","/",null,token,null).code!=403)throw new AssertionError("Old authentication accepted");
                Response saved=request("POST","/api/planner/get",new JSONObject().put("id",id),fresh,null);
                if(saved.code!=200||!new JSONObject(saved.text).getString("title").equals("Runtime pilot fixture"))throw new AssertionError("Committed note lost");
                if(request("POST","/api/planner/delete",new JSONObject().put("id",id),fresh,null).code!=200)throw new AssertionError("Recovery note cleanup");
                if(request("POST","/api/planner/live_push",push,fresh,null).code!=400)throw new AssertionError("Abandoned live session reused");
                report.putString("native_worker_death_scratch_and_database_recovery","PASS");
            }
            test.finish(Activity.RESULT_OK,report);
        }catch(Throwable failure){report.putString("failure",failure.toString());test.finish(Activity.RESULT_CANCELED,report);}
    }
    static final class Response{
        final int code;final String text;
        Response(int code,String text){this.code=code;this.text=text;}
    }
    private static boolean workerRunning(int pid)throws Exception{
        // A zombie has already released its resources. /proc may disappear
        // between existence check and read, which is also a successful exit.
        File stat=new File("/proc/"+pid+"/stat");
        try(BufferedReader in=new BufferedReader(new FileReader(stat))){
            String line=in.readLine();return line!=null&&line.charAt(line.lastIndexOf(')')+2)!='Z';
        }catch(FileNotFoundException gone){
            try{android.system.Os.kill(pid,0);return true;}
            catch(android.system.ErrnoException e){if(e.errno==android.system.OsConstants.ESRCH)return false;throw e;}
        }
    }
    static Response request(String method,String path,JSONObject json,String token,String site)throws Exception{
        return requestBytes(method,path,json==null?null:json.toString().getBytes(StandardCharsets.UTF_8),"application/json",token,site);
    }
    static Response requestBytes(String method,String path,byte[] bytes,String contentType,String token,String site)throws Exception{
        HttpURLConnection conn=(HttpURLConnection)new URL(MainActivity.ORIGIN+path).openConnection(java.net.Proxy.NO_PROXY);
        try{
            conn.setRequestMethod(method);conn.setConnectTimeout(5000);conn.setReadTimeout(path.startsWith("/api/planner/live_")?90000:20000);
            conn.setRequestProperty("Connection","close");
            if(token!=null)conn.setRequestProperty("Cookie","pea_session="+token);
            if(site!=null)conn.setRequestProperty("Sec-Fetch-Site",site);
            if(path.startsWith("/api/planner/"))conn.setRequestProperty("X-Local-Planner","1");
            if(path.startsWith("/api/rss/"))conn.setRequestProperty("X-Local-RSS","1");
            if(path.startsWith("/api/media/"))conn.setRequestProperty("X-Local-Media","1");
            if(bytes!=null){
                conn.setDoOutput(true);conn.setRequestProperty("Content-Type",contentType);
                conn.setRequestProperty("Origin",MainActivity.ORIGIN);
                conn.setFixedLengthStreamingMode(bytes.length);
                try(OutputStream out=conn.getOutputStream()){out.write(bytes);}
            }
            int code=conn.getResponseCode();
            InputStream raw=code>=400?conn.getErrorStream():conn.getInputStream();
            if(raw==null)return new Response(code,"");
            try(InputStream in=raw;ByteArrayOutputStream out=new ByteArrayOutputStream()){
                byte[] buf=new byte[4096];int n;while((n=in.read(buf))!=-1){if(out.size()+n>1024*1024)throw new IOException("Response too large");out.write(buf,0,n);}
                return new Response(code,out.toString("UTF-8"));
            }
        }finally{conn.disconnect();}
    }
}
