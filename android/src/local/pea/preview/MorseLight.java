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
    final Handler ui=new Handler(Looper.getMainLooper());
    final HandlerThread thread=new HandlerThread("mnml-morse");
    final Handler worker;
    volatile Session active;
    MorseLight(Context c){cameras=c.getSystemService(CameraManager.class);thread.start();worker=new Handler(thread.getLooper());}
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
        stop();Session s=new Session(cb,receive);active=s;
        worker.post(()->{try{if(receive)s.open();else s.send(text);}catch(Exception e){s.finish("Unavailable");}});
    }
    void stop(){Session s=active;active=null;if(s!=null){s.cancelled=true;worker.postAtFrontOfQueue(s::close);}}
    void destroy(){stop();thread.quitSafely();}
    final class Session{
        final Callback callback;final boolean receive;
        volatile boolean cancelled;
        CameraDevice device;CameraCaptureSession capture;ImageReader reader;String id;
        boolean torchOn,locked,canLock,finished,signal,candidate;
        long first=-1,lastPublish,candidateAt,lastFrame;
        double baseline;
        int candidateCount;
        int[] pulses;int index;
        final MorseCode.Decoder decoder=new MorseCode.Decoder();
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
            StreamConfigurationMap map=info.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
            Size[] sizes=map==null?null:map.getOutputSizes(ImageFormat.YUV_420_888);
            Size size=sizes==null?null:Arrays.stream(sizes).filter(x->x.getWidth()>=160&&x.getHeight()>=120&&x.getWidth()<=640&&x.getHeight()<=480).min(Comparator.comparingLong(x->Math.abs((long)x.getWidth()*x.getHeight()-320L*240))).orElse(null);
            if(size==null){finish("Unavailable");return;}
            reader=ImageReader.newInstance(size.getWidth(),size.getHeight(),ImageFormat.YUV_420_888,3);
            reader.setOnImageAvailableListener(this::frame,worker);
            worker.postDelayed(timeout,180000);
            emit("Preparing camera",false,0,0);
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
                // Average the brightest 2% of sparse luma samples; no RGB,
                // image copying, image rendering or frame persistence.
                int[] hist=new int[256];int n=0;
                for(int y=0;y<im.getHeight();y+=4)for(int x=0;x<im.getWidth();x+=4){
                    int i=base+y*row+x*pixel;if(i<bytes.limit()){hist[bytes.get(i)&255]++;n++;}
                }
                int left=Math.max(1,n/50),count=left,sum=0;
                for(int i=255;i>=0&&left>0;i--){int k=Math.min(left,hist[i]);sum+=k*i;left-=k;}
                double value=(double)sum/count;
                if(first<0){first=now;baseline=value;}
                if(now-first<1200){baseline=.9*baseline+.1*value;return;}
                if(!locked){locked=true;request();decoder.sample(false,now);emit("Listening",false,value/255,0);return;}
                double threshold=Math.max(9,baseline*.16);
                boolean high=value>baseline+threshold*(signal?.55:1);
                if(high!=candidate){candidate=high;candidateAt=now;candidateCount=1;}
                else candidateCount++;
                if(candidate!=signal&&candidateCount>=2){signal=candidate;decoder.sample(signal,candidateAt);}
                else if(candidate==signal)decoder.sample(signal,now);
                if(!signal&&!candidate)baseline=.995*baseline+.005*value;
                if(now-lastPublish>=100){lastPublish=now;emit(baseline>239?"Too bright":"Listening",false,value/255,0);}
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
