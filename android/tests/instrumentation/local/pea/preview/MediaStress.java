package local.pea.preview;

import android.app.*;
import android.content.Context;
import android.media.MediaMetadataRetriever;
import android.os.*;
import java.io.*;
import java.net.*;
import java.nio.*;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;
import static local.pea.preview.RuntimePilotSmoke.*;
import static local.pea.preview.RuntimeSchedulerSmoke.*;

final class MediaStress {
    private static File fixture(Instrumentation t,String name)throws Exception{
        File f=File.createTempFile("stress-",".fixture",t.getTargetContext().getCacheDir());
        try(InputStream in=t.getContext().getAssets().open(name);OutputStream out=new FileOutputStream(f)){
            byte[] buf=new byte[65536];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);
        }return f;
    }
    private static void upload(File file,OutputStream out)throws IOException{
        try(InputStream in=new FileInputStream(file)){byte[] buf=new byte[65536];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);}
    }
    private static JSONObject ok(Response r,String label)throws Exception{
        if(r.code!=200)throw new AssertionError(label+" HTTP "+r.code);return new JSONObject(r.text);
    }
    private static void edit(File source,File target,String token,String query)throws Exception{
        HttpURLConnection c=(HttpURLConnection)new URL(MainActivity.ORIGIN+"/api/media/edit?"+query).openConnection(Proxy.NO_PROXY);
        try{
            c.setRequestMethod("POST");c.setDoOutput(true);c.setConnectTimeout(5000);c.setReadTimeout(190000);
            c.setRequestProperty("Cookie","pea_session="+token);c.setRequestProperty("Origin",MainActivity.ORIGIN);
            c.setRequestProperty("Connection","close");c.setRequestProperty("X-Local-Media","1");c.setRequestProperty("Content-Type","application/octet-stream");
            c.setFixedLengthStreamingMode(source.length());
            try(OutputStream out=c.getOutputStream()){upload(source,out);}
            if(c.getResponseCode()!=200)throw new AssertionError("Edit HTTP "+c.getResponseCode());
            try(InputStream in=c.getInputStream();OutputStream out=new FileOutputStream(target)){
                byte[] buf=new byte[65536];int n;long size=0;while((n=in.read(buf))!=-1){size+=n;if(size>128L*1024*1024)throw new IOException("Oversized result");out.write(buf,0,n);}
                if(size!=c.getContentLengthLong())throw new AssertionError("Incomplete output");
            }
        }finally{c.disconnect();}
    }
    private static void video(File f,int w,int h,long ms)throws Exception{
        try(MediaMetadataRetriever m=new MediaMetadataRetriever()){
            m.setDataSource(f.getPath());
            if(Integer.parseInt(m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_WIDTH))!=w||
                Integer.parseInt(m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_HEIGHT))!=h||
                Math.abs(Long.parseLong(m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION))-ms)>500||
                !"yes".equals(m.extractMetadata(MediaMetadataRetriever.METADATA_KEY_HAS_AUDIO)))
                throw new AssertionError("Video metadata mismatch");
        }
    }
    static void run(Instrumentation test,int pairs){
        Bundle report=new Bundle();Context app=test.getTargetContext();
        if(!BuildConfig.RUNTIME_RETIRE||!app.getPackageName().endsWith(".runtimepilot")||pairs<1||pairs>4){report.putString("failure","Not isolated retirement pilot");test.finish(Activity.RESULT_CANCELED,report);return;}
        List<File> files=new ArrayList<>();ExecutorService pool=Executors.newSingleThreadExecutor();
        long started=SystemClock.elapsedRealtime();
        try{
            File source=fixture(test,"video.mp4"),raw=fixture(test,"fixture.dng"),speech=fixture(test,"speech.pcm");
            File target=File.createTempFile("stress-output-",".mp4",app.getCacheDir());
            Collections.addAll(files,source,raw,speech,target);
            report.putLong("video_input_bytes",source.length());
            try(RuntimeClient client=new RuntimeClient(app)){
                String token=client.start(true,false);
                int feed=ok(request("POST","/api/rss/feed",new JSONObject().put("url","https://www.rfc-editor.org/rfcrss.xml").put("title","Public RFC test feed"),token,null),"Feed").getInt("id");
                Future<int[]> network=pool.submit(()->{
                    int success=0,unchanged=0,errors=0;
                    for(int i=0;i<(pairs==1?6:12);i++){
                        try{
                            JSONObject result=ok(request("POST","/api/rss/refresh",new JSONObject().put("id",feed),token,null),"Refresh");
                            if(result.has("error"))errors++;
                            else if(result.optBoolean("unchanged")){success++;unchanged++;}
                            else if(result.has("new"))success++;
                            else errors++;
                        }catch(Exception|AssertionError e){errors++;}
                        SystemClock.sleep(pairs==1?1200:15000);
                    }
                    return new int[]{success,unchanged,errors};
                });
                long mediaStart=SystemClock.elapsedRealtime();
                for(int pair=0;pair<pairs;pair++){
                    edit(source,target,token,"kind=video&op=right");video(target,720,1280,60000);
                    edit(source,target,token,"kind=video&op=flip-h");video(target,1280,720,60000);
                    if(client.nativeWorkerBusyForTest())throw new AssertionError("Native worker retained after export");
                    Bundle step=new Bundle();step.putInt("completed_video_exports",(pair+1)*2);test.sendStatus(1,step);
                }
                report.putInt("completed_video_exports",pairs*2);
                report.putLong("completed_video_export_ms",SystemClock.elapsedRealtime()-mediaStart);
                // Interrupt a real upload-complete encode over a dedicated
                // request socket, then require drain and a fresh successful edit.
                try(Socket socket=new Socket("127.0.0.1",BuildConfig.RUNTIME_PORT)){
                    OutputStream out=socket.getOutputStream();
                    String head="POST /api/media/edit?kind=video&op=flip-v HTTP/1.1\r\nHost: 127.0.0.1:"+BuildConfig.RUNTIME_PORT+"\r\nOrigin: "+MainActivity.ORIGIN+"\r\nCookie: pea_session="+token+"\r\nX-Local-Media: 1\r\nContent-Type: application/octet-stream\r\nContent-Length: "+source.length()+"\r\nConnection: close\r\n\r\n";
                    out.write(head.getBytes(java.nio.charset.StandardCharsets.US_ASCII));upload(source,out);out.flush();
                    long until=SystemClock.elapsedRealtime()+8000;
                    while(!client.nativeWorkerBusyForTest()&&SystemClock.elapsedRealtime()<until)SystemClock.sleep(50);
                    if(!client.nativeWorkerBusyForTest())throw new AssertionError("Native export not admitted");
                    SystemClock.sleep(500);
                    if(!client.nativeWorkerBusyForTest())throw new AssertionError("Export ended before cancellation");
                }
                int[] results=network.get(240,TimeUnit.SECONDS);
                report.putInt("rss_public_refresh_success",results[0]);report.putInt("rss_304",results[1]);report.putInt("rss_errors",results[2]);
                if(results[2]!=0||results[0]!=(pairs==1?6:12))throw new AssertionError("Public feed refresh failed");
                long seq=RuntimeClient.nextStateSequence(),until=SystemClock.elapsedRealtime()+15000;
                while(!client.drain(seq)&&SystemClock.elapsedRealtime()<until)SystemClock.sleep(100);
                if(client.nativeWorkerBusyForTest()||!client.drain(seq))throw new AssertionError("Cancelled worker not drained");
                client.start(true,false);
                edit(source,target,token,"kind=video&op=trim&start=0&end=5");video(target,1280,720,5000);
                report.putString("cancelled_export_and_retry","PASS");
                edit(raw,target,token,"kind=image&op=raw");
                try(DataInputStream png=new DataInputStream(new FileInputStream(target))){
                    if(png.readLong()!=0x89504e470d0a1a0aL)throw new AssertionError("RAW output not PNG");
                    png.skipBytes(8);if(png.readInt()!=256||png.readInt()!=192)throw new AssertionError("RAW dimensions");
                }
                report.putString("actual_raw_development","PASS");
                client.state(true,true);
                String live=UUID.randomUUID().toString().replace("-","");
                ok(request("POST","/api/planner/live_start",new JSONObject().put("token",live),token,null),"Speech start");
                StringBuilder words=new StringBuilder();
                try(DataInputStream pcm=new DataInputStream(new FileInputStream(speech))){
                    // One-second windows also fit the request budget with JSONObject slash escaping.
                    byte[] buf=new byte[32000];long remaining=speech.length();
                    while(remaining>0){
                        int n=(int)Math.min(remaining,buf.length);pcm.readFully(buf,0,n);remaining-=n;
                        words.append(ok(request("POST","/api/planner/live_push",new JSONObject().put("token",live).put("pcm",android.util.Base64.encodeToString(buf,0,n,android.util.Base64.NO_WRAP)),token,null),"Speech window").getString("text"));
                    }
                }
                words.append(ok(request("POST","/api/planner/live_finish",new JSONObject().put("token",live),token,null),"Speech finish").getString("text"));
                client.state(false,false);
                String recognized=words.toString().toLowerCase(Locale.ROOT);
                if(!recognized.contains("american")||!recognized.contains("country"))throw new AssertionError("Expected speech words missing");
                report.putString("actual_live_speech","PASS");
                ok(request("POST","/api/rss/delete",new JSONObject().put("id",feed),token,null),"Feed cleanup");
            }
            retire(app);
            report.putLong("elapsed_ms",SystemClock.elapsedRealtime()-started);
            report.putString("native_media_stress","PASS");
            test.finish(Activity.RESULT_OK,report);
        }catch(Throwable failure){report.putString("failure",failure.toString());test.finish(Activity.RESULT_CANCELED,report);}
        finally{pool.shutdownNow();for(File file:files)file.delete();}
    }
}
