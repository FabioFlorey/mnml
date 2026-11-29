package local.pea.preview;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.ImageFormat;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.hardware.camera2.*;
import android.hardware.camera2.params.StreamConfigurationMap;
import android.media.Image;
import android.media.ImageReader;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Base64;
import android.util.Size;
import org.json.JSONArray;
import org.json.JSONObject;
import java.nio.ByteBuffer;
import java.util.Arrays;
import java.util.Collections;

/** One foreground-only camera measurement. Frames are sampled and released
 * on a worker; no video or image is written to storage. */
final class MeasurementCamera {
    interface Callback {void update(JSONObject value);}
    private final Context context;
    private final CameraManager cameras;
    private final SensorManager sensors;
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final HandlerThread thread=new HandlerThread("mnml-optical-measurement");
    private final Handler worker;
    private volatile Session active;
    MeasurementCamera(Context c){
        context=c.getApplicationContext();cameras=context.getSystemService(CameraManager.class);sensors=context.getSystemService(SensorManager.class);
        thread.start();worker=new Handler(thread.getLooper());
    }
    boolean allowed(){return context.checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED;}
    void start(String kind,int rotation,Callback cb){
        stop();
        if(!allowed()){cb.update(MonitorInstruments.status("Permission required"));return;}
        Session s=new Session("pulse".equals(kind),rotation,cb);active=s;worker.post(s::open);
    }
    void stop(){
        Session s=active;active=null;
        if(s!=null){s.cancelled=true;worker.postAtFrontOfQueue(s::close);}
    }
    void destroy(){stop();thread.quitSafely();}
    static void put(JSONObject o,String k,Object v){MonitorInstruments.put(o,k,v);}
    static JSONArray array(double[] values){JSONArray a=new JSONArray();if(values!=null)for(double v:values)a.put(Double.isFinite(v)?v:JSONObject.NULL);return a;}
    final class Session implements SensorEventListener {
        final boolean pulse;
        final int displayRotation;
        final Callback callback;
        final CameraMeasurements.Pulse optical=new CameraMeasurements.Pulse();
        final CameraMeasurements.Breath breath=new CameraMeasurements.Breath();
        volatile boolean cancelled;
        CameraDevice device;
        CameraCaptureSession capture;
        ImageReader reader;
        long firstFrame=-1,lastFrame=-1,lastPublish,lastMotion,lastEstimate,lastExposure,previousExposure;
        int orientation;
        boolean motionSensor,exposureLocked,canLockExposure,completed;
        long startWall=SystemClock.elapsedRealtime();
        final Runnable timeout=()->{if(!cancelled&&!completed)fail("Insufficient optical signal");};
        Session(boolean pulse,int rotation,Callback cb){this.pulse=pulse;displayRotation=rotation;callback=cb;}
        boolean live(){return !cancelled&&!completed&&active==this;}
        void emit(JSONObject value){
            ui.post(()->{if(!cancelled&&active==this)callback.update(value);});
        }
        void fail(String state){
            if(!live())return;completed=true;JSONObject o=MonitorInstruments.status(state);put(o,"done",true);emit(o);close();
        }
        void open(){
            if(!live())return;
            try{
                if(cameras==null){fail("Camera unavailable");return;}
                String chosen=null;CameraCharacteristics info=null;
                for(String id:cameras.getCameraIdList()){
                    CameraCharacteristics c=cameras.getCameraCharacteristics(id);Integer facing=c.get(CameraCharacteristics.LENS_FACING);
                    if(facing==null||facing!=(pulse?CameraCharacteristics.LENS_FACING_BACK:CameraCharacteristics.LENS_FACING_FRONT))continue;
                    if(pulse&&!Boolean.TRUE.equals(c.get(CameraCharacteristics.FLASH_INFO_AVAILABLE)))continue;
                    chosen=id;info=c;break;
                }
                if(chosen==null){fail(pulse?"Rear camera with torch required":"Front camera unavailable");return;}
                Integer sensorOrientation=info.get(CameraCharacteristics.SENSOR_ORIENTATION);
                orientation=((sensorOrientation==null?0:sensorOrientation)+(pulse?-1:1)*displayRotation*90+360)%360;
                canLockExposure=Boolean.TRUE.equals(info.get(CameraCharacteristics.CONTROL_AE_LOCK_AVAILABLE));
                StreamConfigurationMap map=info.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
                Size[] sizes=map==null?null:map.getOutputSizes(ImageFormat.YUV_420_888);
                if(sizes==null||sizes.length==0){fail("Camera unavailable");return;}
                Size size=Arrays.stream(sizes).filter(x->x.getWidth()>=160&&x.getHeight()>=120&&x.getWidth()<=640&&x.getHeight()<=480).min(java.util.Comparator.comparingLong(x->Math.abs((long)x.getWidth()*x.getHeight()-320L*240))).orElse(null);
                if(size==null){fail("Low-resolution camera unavailable");return;}
                reader=ImageReader.newInstance(size.getWidth(),size.getHeight(),ImageFormat.YUV_420_888,3);
                reader.setOnImageAvailableListener(this::frame,worker);
                if(sensors!=null){for(int type:new int[]{Sensor.TYPE_LINEAR_ACCELERATION,Sensor.TYPE_GYROSCOPE}){
                    Sensor sensor=sensors.getDefaultSensor(type);
                    if(sensor!=null)motionSensor|=sensors.registerListener(this,sensor,SensorManager.SENSOR_DELAY_GAME,worker);
                }}
                worker.postDelayed(timeout,pulse?35000:70000);
                cameras.openCamera(chosen,new CameraDevice.StateCallback(){
                    @Override public void onOpened(CameraDevice d){if(!live()){d.close();return;}device=d;configure();}
                    @Override public void onDisconnected(CameraDevice d){d.close();fail("Camera interrupted");}
                    @Override public void onError(CameraDevice d,int error){d.close();fail("Camera unavailable");}
                },worker);
                emit(MonitorInstruments.status("Preparing camera"));
            }catch(SecurityException ex){fail("Permission required");}
            catch(Exception ex){fail("Camera unavailable");}
        }
        void configure(){
            try{
                device.createCaptureSession(Collections.singletonList(reader.getSurface()),new CameraCaptureSession.StateCallback(){
                    @Override public void onConfigured(CameraCaptureSession s){if(!live()){s.close();return;}capture=s;request(false);}
                    @Override public void onConfigureFailed(CameraCaptureSession s){s.close();fail("Camera unavailable");}
                },worker);
            }catch(Exception e){fail("Camera unavailable");}
        }
        void request(boolean lock){
            try{
                CaptureRequest.Builder b=device.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);
                b.addTarget(reader.getSurface());
                b.set(CaptureRequest.CONTROL_AE_MODE,CaptureRequest.CONTROL_AE_MODE_ON);
                if(pulse)b.set(CaptureRequest.FLASH_MODE,CaptureRequest.FLASH_MODE_TORCH);
                if(canLockExposure)b.set(CaptureRequest.CONTROL_AE_LOCK,lock);
                capture.setRepeatingRequest(b.build(),new CameraCaptureSession.CaptureCallback(){
                    @Override public void onCaptureCompleted(CameraCaptureSession s,CaptureRequest req,TotalCaptureResult result){
                        Long exposure=result.get(CaptureResult.SENSOR_EXPOSURE_TIME);Integer iso=result.get(CaptureResult.SENSOR_SENSITIVITY);
                        if(exposure!=null&&iso!=null&&exposure>0&&iso>0){
                            long product=exposure*iso;
                            if(previousExposure>0&&Math.abs(product/(double)previousExposure-1)>.15)lastExposure=SystemClock.elapsedRealtime();
                            previousExposure=product;
                        }
                    }
                },worker);
            }catch(Exception e){fail("Camera unavailable");}
        }
        @Override public void onSensorChanged(SensorEvent event){
            if(event.values.length<3)return;double n=Math.sqrt(event.values[0]*event.values[0]+event.values[1]*event.values[1]+event.values[2]*event.values[2]);
            if(n>(event.sensor.getType()==Sensor.TYPE_GYROSCOPE?.30:.6))lastMotion=SystemClock.elapsedRealtime();
        }
        @Override public void onAccuracyChanged(Sensor sensor,int accuracy){}
        int sample(Image.Plane plane,int x,int y){
            ByteBuffer b=plane.getBuffer();int index=y*plane.getRowStride()+x*plane.getPixelStride();
            return index>=0&&index<b.limit()?b.get(index)&255:0;
        }
        double clamp(double x){return Math.max(0,Math.min(255,x));}
        void frame(ImageReader source){
            // acquireLatestImage and close even if the session has ended.
            try(Image image=source.acquireLatestImage()){
                if(image==null||!live())return;
                if(!allowed()){fail("Permission required");return;}
                long nanos=image.getTimestamp(),now=SystemClock.elapsedRealtime();
                if(firstFrame<0)firstFrame=nanos;
                double t=(nanos-firstFrame)/1e9;
                if(lastFrame>0&&nanos-lastFrame<(pulse?30000000L:90000000L))return;
                lastFrame=nanos;
                boolean moving=lastMotion>0&&now-lastMotion<500||lastExposure>0&&now-lastExposure<500;
                if(pulse)readPulse(image,t,now,moving);else readBreath(image,t,now,moving);
            }catch(IllegalStateException ignored){}catch(RuntimeException e){fail("Camera interrupted");}
        }
        void readPulse(Image im,double t,long now,boolean moving){
            if(t<2.5){if(now-lastPublish>400){emit(MonitorInstruments.status("Let exposure settle"));lastPublish=now;}return;}
            if(!exposureLocked&&canLockExposure){exposureLocked=true;request(true);optical.clear();return;}
            Image.Plane[] planes=im.getPlanes();int w=im.getWidth(),h=im.getHeight();double[] green=new double[9];boolean[] valid=new boolean[9];
            int good=0;
            for(int j=0;j<3;j++)for(int i=0;i<3;i++){
                int k=j*3+i,cx=w*(i+2)/6,cy=h*(j+2)/6,rx=Math.max(8,w/14),ry=Math.max(8,h/14),n=0,usable=0;
                double sumG=0,sumR=0,sumB=0;
                for(int y=cy-ry;y<cy+ry;y+=4)for(int x=cx-rx;x<cx+rx;x+=4){
                    double Y=1.164*(sample(planes[0],x,y)-16),U=sample(planes[1],x/2,y/2)-128,V=sample(planes[2],x/2,y/2)-128;
                    double r=clamp(Y+1.596*V),g=clamp(Y-.392*U-.813*V),b=clamp(Y+2.017*U);
                    sumR+=r;sumG+=g;sumB+=b;n++;if(g>5&&g<245&&r>35&&r>g*1.10&&r>b*1.15)usable++;
                }
                green[k]=sumG/Math.max(1,n);valid[k]=n>0&&usable>=n*.8&&sumR>sumB*1.15;if(valid[k])good++;
            }
            boolean clean=optical.feed(t,green,valid,moving);
            if(clean&&optical.span()>=10&&now-lastEstimate>=800){
                lastEstimate=now;CameraMeasurements.Result r=optical.estimate();if(Double.isFinite(r.rate)){complete(r);return;}
            }
            if(t>=30){fail("Insufficient optical signal");return;}
            if(now-lastPublish>=250){
                JSONObject o=MonitorInstruments.status(good<4?"Cover lens":moving||!clean?"Hold still":"Measuring pulse");
                put(o,"progress",Math.min(.95,optical.span()/12));put(o,"motionSensor",motionSensor);emit(o);lastPublish=now;
            }
        }
        void readBreath(Image im,double t,long now,boolean moving){
            Image.Plane plane=im.getPlanes()[0];int w=im.getWidth(),h=im.getHeight(),edge=Math.min(w,h),left=(w-edge)/2,top=(h-edge)/2;
            byte[] luma=new byte[96*96];
            for(int y=0;y<96;y++)for(int x=0;x<96;x++){
                int u=x,v=y;
                if(orientation==90){u=y;v=95-x;}else if(orientation==180){u=95-x;v=95-y;}else if(orientation==270){u=95-y;v=x;}
                luma[y*96+x]=(byte)sample(plane,left+u*(edge-1)/95,top+v*(edge-1)/95);
            }
            if(t<2){if(now-lastPublish>400){JSONObject o=MonitorInstruments.status("Frame upper torso");put(o,"preview",Base64.encodeToString(luma,Base64.NO_WRAP));emit(o);lastPublish=now;}return;}
            boolean clean=breath.feed(t-2,luma,moving);
            if(t>=62){CameraMeasurements.Result r=breath.finish();if(Double.isFinite(r.rate))complete(r);else fail("Repeat capture");return;}
            if(now-lastPublish>=250){
                JSONObject o=MonitorInstruments.status(clean?"Measuring breathing":moving?"Hold still":"Frame torso and background");
                put(o,"progress",Math.min(1,(t-2)/60));put(o,"preview",Base64.encodeToString(luma,Base64.NO_WRAP));put(o,"motionSensor",motionSensor);emit(o);lastPublish=now;
            }
            Arrays.fill(luma,(byte)0);
        }
        void complete(CameraMeasurements.Result r){
            if(!live())return;completed=true;JSONObject o=MonitorInstruments.status("Measurement complete");put(o,"done",true);put(o,"rate",r.rate);put(o,"cycles",r.cycles);put(o,"span",r.span);put(o,"motionSensor",motionSensor);put(o,"times",array(r.times));put(o,"trace",array(r.trace));put(o,"markers",array(r.markers));emit(o);close();
        }
        void close(){
            worker.removeCallbacks(timeout);if(sensors!=null)sensors.unregisterListener(this);
            if(capture!=null){try{capture.stopRepeating();capture.abortCaptures();}catch(Exception ignored){}capture.close();capture=null;}
            if(device!=null){device.close();device=null;}
            if(reader!=null){reader.setOnImageAvailableListener(null,null);reader.close();reader=null;}
            optical.clear();breath.clear();
        }
    }
}
