package local.pea.preview;

import android.content.Context;
import android.graphics.ImageFormat;
import android.hardware.camera2.*;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.Image;
import android.media.ImageReader;
import android.os.*;
import android.util.Size;
import java.nio.ByteBuffer;
import java.util.*;
import org.json.JSONObject;

/** Foreground optical Morse. Only scalar brightness leaves the camera worker. */
final class MorseLight {
    interface Callback {void update(JSONObject data);}
    final CameraManager cameras;
    private final Context context;
    final Handler ui=new Handler(Looper.getMainLooper());
    HandlerThread thread;
    Handler worker;
    volatile Session active;
    MorseLight(Context c){context=c.getApplicationContext();cameras=c.getSystemService(CameraManager.class);}
    boolean available(boolean torch){try{return choose(torch)!=null;}catch(Exception e){return false;}}
    String choose(boolean torch)throws CameraAccessException{
        if(cameras==null)return null;
        for(String id:cameras.getCameraIdList()){
            CameraCharacteristics c=cameras.getCameraCharacteristics(id);
            if(!Objects.equals(c.get(CameraCharacteristics.LENS_FACING),CameraCharacteristics.LENS_FACING_BACK))continue;
            if(!torch||Boolean.TRUE.equals(c.get(CameraCharacteristics.FLASH_INFO_AVAILABLE)))return id;
        }return null;
    }
    void start(String text,boolean receive,Callback cb){
        stop();ensureWorker();Session s=new Session(cb,receive);active=s;
        worker.post(()->{try{if(receive)s.open();else s.send(text);}catch(Exception e){s.finish("Unavailable");}});
    }
    void stop(){Session s=active;active=null;if(s!=null){s.cancelled=true;worker.postAtFrontOfQueue(s::close);}}
    private void ensureWorker(){
        if(worker!=null)return;
        thread=new HandlerThread("mnml-morse");
        thread.start();worker=new Handler(thread.getLooper());
    }
    void destroy(){stop();if(thread!=null)thread.quitSafely();}
    final class Session{
        final Callback callback;final boolean receive;
        volatile boolean cancelled;
        CameraDevice device;CameraCaptureSession capture;ImageReader reader;String id;
        boolean torchOn,locked,canLock,finished,signal,candidate;
        long first=-1,lastPublish,candidateAt,lastFrame;
        int exposureCompensation;
        final MorseOptical optical=new MorseOptical();
        final double[] tiles=new double[MorseOptical.N];
        final int[] counts=new int[MorseOptical.N];
        int candidateCount;
        int[] pulses;int index;
        final MorseCode.Decoder decoder=optical.decoder;
        final Runnable next=this::pulse,timeout=()->finish("Stopped");
        Session(Callback cb,boolean rx){callback=cb;receive=rx;}
        boolean live(){return active==this&&!cancelled&&!finished;}
        void emit(String state,boolean done,double level,int progress){
            JSONObject o=new JSONObject();try{o.put("state",state);o.put("done",done);o.put("level",level);o.put("signal",signal);o.put("progress",progress);if(receive)o.put("text",decoder.value());}catch(Exception ignored){}
            ui.post(()->{if(active==this&&!cancelled)callback.update(o);});
        }
        void send(String text)throws Exception{
            if(!live())return;pulses=MorseCode.encode(text);id=choose(true);if(id==null){finish("Unavailable");return;}pulse();
        }
        void pulse(){
            if(!live())return;
            try{
                if(index>=pulses.length){finish("Sent");return;}
                int p=pulses[index++];torchOn=p>0;cameras.setTorchMode(id,torchOn);signal=torchOn;
                emit("Sending",false,torchOn?1:0,index*100/pulses.length);
                worker.postDelayed(next,Math.abs(p)*MorseCode.UNIT);
            }catch(Exception e){finish("Torch unavailable");}
        }
        void open()throws Exception{
            if(!live())return;id=choose(false);if(id==null){finish("Unavailable");return;}
            CameraCharacteristics info=cameras.getCameraCharacteristics(id);
            canLock=Boolean.TRUE.equals(info.get(CameraCharacteristics.CONTROL_AE_LOCK_AVAILABLE));
            android.util.Range<Integer> range=info.get(CameraCharacteristics.CONTROL_AE_COMPENSATION_RANGE);
            android.util.Rational step=info.get(CameraCharacteristics.CONTROL_AE_COMPENSATION_STEP);
            if(range!=null&&step!=null&&step.doubleValue()>0)exposureCompensation=Math.max(range.getLower(),Math.min(range.getUpper(),(int)Math.round(-1.5/step.doubleValue())));
            StreamConfigurationMap map=info.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            Size[] sizes=map==null?null:map.getOutputSizes(ImageFormat.YUV_420_888);
            Size size=sizes==null?null:Arrays.stream(sizes).filter(x->x.getWidth()>=160&&x.getHeight()>=120&&x.getWidth()<=640&&x.getHeight()<=480).min(Comparator.comparingLong(x->Math.abs((long)x.getWidth()*x.getHeight()-320L*240))).orElse(null);
            if(size==null){finish("Unavailable");return;}
            reader=ImageReader.newInstance(size.getWidth(),size.getHeight(),ImageFormat.YUV_420_888,3);
            reader.setOnImageAvailableListener(this::frame,worker);
            worker.postDelayed(timeout,180000);
            emit("Preparing camera",false,0,0);
            if(context.checkSelfPermission(android.Manifest.permission.CAMERA)!=android.content.pm.PackageManager.PERMISSION_GRANTED){finish("Camera permission required");return;}
            cameras.openCamera(id,new CameraDevice.StateCallback(){
                @Override public void onOpened(CameraDevice d){if(!live()){d.close();return;}device=d;configure();}
                @Override public void onDisconnected(CameraDevice d){d.close();finish("Camera interrupted");}
                @Override public void onError(CameraDevice d,int error){d.close();finish("Camera unavailable");}
            },worker);
        }
        void configure(){
            try{device.createCaptureSession(Collections.singletonList(reader.getSurface()),new CameraCaptureSession.StateCallback(){
                @Override public void onConfigured(CameraCaptureSession s){if(!live()){s.close();return;}capture=s;request();}
                @Override public void onConfigureFailed(CameraCaptureSession s){s.close();finish("Camera unavailable");}
            },worker);}catch(Exception e){finish("Camera unavailable");}
        }
        void request(){
            try{CaptureRequest.Builder b=device.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
                b.addTarget(reader.getSurface());b.set(CaptureRequest.CONTROL_AE_MODE,CaptureRequest.CONTROL_AE_MODE_ON);
                b.set(CaptureRequest.FLASH_MODE,CaptureRequest.FLASH_MODE_OFF);
                b.set(CaptureRequest.CONTROL_AE_EXPOSURE_COMPENSATION,exposureCompensation);
                if(canLock)b.set(CaptureRequest.CONTROL_AE_LOCK,locked);
                capture.setRepeatingRequest(b.build(),null,worker);
            }catch(Exception e){finish("Camera unavailable");}
        }
        void frame(ImageReader r){
            if(!live())return;
            try(Image im=r.acquireLatestImage()){
                if(im==null)return;
                long now=im.getTimestamp()/1000000L;
                Image.Plane p=im.getPlanes()[0];ByteBuffer bytes=p.getBuffer();int base=bytes.position(),row=p.getRowStride(),pixel=p.getPixelStride();
                // Coarse per-tile bright-weighted means. The localized
                // contrast detector ignores static bright backgrounds.
                Arrays.fill(tiles,0);Arrays.fill(counts,0);
                for(int y=0;y<im.getHeight();y+=2)for(int x=0;x<im.getWidth();x+=2){
                    int i=base+y*row+x*pixel;
                    if(i>=bytes.limit())continue;
                    int tile=(y*MorseOptical.ROWS/im.getHeight())*MorseOptical.COLS+x*MorseOptical.COLS/im.getWidth();
                    int v=bytes.get(i)&255;tiles[tile]+=v*v;counts[tile]++;
                }
                for(int i=0;i<tiles.length;i++)tiles[i]=Math.sqrt(tiles[i]/Math.max(1,counts[i]));
                if(first<0)first=now;
                if(now-first<1200){if(now-lastPublish>=100){lastPublish=now;emit("Calibrating",false,0,0);}return;}
                if(!locked){locked=true;request();return;}
                optical.sample(tiles,now);signal=optical.signal;
                if(now-lastPublish>=80){lastPublish=now;emit(optical.frames<=12?"Calibrating":"Listening",false,optical.level,0);}
                lastFrame=now;
            }catch(Exception e){finish("Camera interrupted");}
        }
        void finish(String state){if(!live())return;finished=true;close();emit(state,true,0,100);}
        void close(){
            worker.removeCallbacks(next);worker.removeCallbacks(timeout);
            if(torchOn&&id!=null)try{cameras.setTorchMode(id,false);}catch(Exception ignored){}
            torchOn=false;signal=false;
            if(capture!=null){capture.close();capture=null;}
            if(device!=null){device.close();device=null;}
            if(reader!=null){reader.close();reader=null;}
            if(pulses!=null){Arrays.fill(pulses,0);pulses=null;}
        }
    }
}
