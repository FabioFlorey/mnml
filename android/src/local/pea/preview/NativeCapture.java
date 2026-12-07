package local.pea.preview;

import android.app.Activity;
import android.content.ClipData;
import android.content.Intent;
import android.net.Uri;
import android.provider.MediaStore;
import android.webkit.ValueCallback;
import android.widget.Toast;
import java.io.*;
import java.util.UUID;

/** Delegate capture to the user's Android camera. The editor owns the temporary file. */
final class NativeCapture {
    static final int REQUEST=16,PERMISSION=17;
    static final long MAX_BYTES=128L*1024*1024;
    private final Activity activity;
    private File pending,delivered;
    private ValueCallback<Uri[]> callback;
    private boolean video,closed,permissionOutstanding,cameraOutstanding;
    private long limit;
    private int seconds;
    NativeCapture(Activity activity){
        this.activity=activity;
        File[] old=CaptureProvider.directory(activity).listFiles();
        if(old!=null)for(File f:old)if(CaptureProvider.validName(f.getName())&&f.isFile())f.delete();
    }
    boolean busy(){return callback!=null||permissionOutstanding||cameraOutstanding;}
    void start(boolean video,long bytes,int seconds,ValueCallback<Uri[]> callback){
        if(closed||busy()||delivered!=null){callback.onReceiveValue(null);toast("Finish importing the previous capture first.");return;}
        this.callback=callback;this.video=video;this.limit=Math.max(1,Math.min(MAX_BYTES,bytes));this.seconds=Math.max(1,Math.min(3600,seconds));
        if(activity.checkSelfPermission(android.Manifest.permission.CAMERA)!=android.content.pm.PackageManager.PERMISSION_GRANTED){
            permissionOutstanding=true;
            try{activity.requestPermissions(new String[]{android.Manifest.permission.CAMERA},PERMISSION);}catch(RuntimeException e){permissionOutstanding=false;fail("Camera permission unavailable.");}
        }else launch();
    }
    void permission(boolean granted){permissionOutstanding=false;if(callback==null)return;if(granted)launch();else fail("Camera permission denied.");}
    private void launch(){
        if(closed||callback==null)return;
        try{
            File dir=CaptureProvider.directory(activity);
            if(!dir.isDirectory()&&!dir.mkdirs())throw new IOException("Unable to create capture directory");
            pending=new File(dir,"capture-"+UUID.randomUUID()+(video?".mp4":".jpg"));
            if(!pending.createNewFile())throw new IOException("Capture file already exists");
            Uri uri=CaptureProvider.uri(pending);
            Intent intent=new Intent(video?MediaStore.ACTION_VIDEO_CAPTURE:MediaStore.ACTION_IMAGE_CAPTURE)
                .putExtra(MediaStore.EXTRA_OUTPUT,uri)
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
            intent.setClipData(ClipData.newRawUri("mnml capture",uri));
            if(video)intent.putExtra(MediaStore.EXTRA_SIZE_LIMIT,limit).putExtra(MediaStore.EXTRA_DURATION_LIMIT,seconds).putExtra(MediaStore.EXTRA_VIDEO_QUALITY,1);
            cameraOutstanding=true;activity.startActivityForResult(intent,REQUEST);
        }catch(IOException|RuntimeException e){cameraOutstanding=false;fail("Unable to open Android camera.");}
    }
    void result(int result,Intent data){
        cameraOutstanding=false;if(callback==null||pending==null)return;
        File target=pending;
        activity.revokeUriPermission(CaptureProvider.uri(target),Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);
        if(result!=Activity.RESULT_OK){finish(null);return;}
        // Some camera apps return a content URI instead of using EXTRA_OUTPUT.
        // Copy only that explicitly returned capture, locally and within the limit.
        Uri returned=data==null?null:data.getData();
        long max=limit;
        new Thread(()->{
            boolean ok=false;
            try{
                if(target.length()==0&&returned!=null&&"content".equals(returned.getScheme())&&!CaptureProvider.uri(target).equals(returned)){
                    try(InputStream in=activity.getContentResolver().openInputStream(returned);OutputStream out=new FileOutputStream(target)){
                        if(in==null)throw new IOException("No capture");
                        byte[] buf=new byte[65536];long total=0;int n;
                        while((n=in.read(buf))!=-1){total+=n;if(total>max)throw new IOException("Capture exceeds limit");out.write(buf,0,n);}
                    }
                }
                ok=target.length()>0&&target.length()<=max;
            }catch(IOException|RuntimeException ignored){}
            final boolean valid=ok;
            activity.runOnUiThread(()->{
                if(closed||pending!=target){target.delete();return;}
                if(valid){delivered=target;pending=null;finish(CaptureProvider.uri(target));}
                else fail("Capture is empty or exceeds the media size limit.");
            });
        },"pea-camera-result").start();
    }
    void release(String name){if(delivered!=null&&delivered.getName().equals(name)){delivered.delete();delivered=null;}}
    private void toast(String text){Toast.makeText(activity,text,Toast.LENGTH_LONG).show();}
    private void fail(String message){toast(message);finish(null);}
    private void finish(Uri result){
        if(pending!=null){activity.revokeUriPermission(CaptureProvider.uri(pending),Intent.FLAG_GRANT_READ_URI_PERMISSION|Intent.FLAG_GRANT_WRITE_URI_PERMISSION);pending.delete();pending=null;}
        ValueCallback<Uri[]> cb=callback;callback=null;
        if(cb!=null)try{cb.onReceiveValue(result==null?null:new Uri[]{result});}catch(RuntimeException failure){AppDiagnostics.warn("Capture callback unavailable",failure);}
    }
    void cancel(){finish(null);if(delivered!=null){delivered.delete();delivered=null;}}
    void destroy(){closed=true;cancel();}
}
