package local.pea.preview;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.graphics.ImageFormat;
import android.graphics.Rect;
import android.util.Base64;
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
    private HandlerThread thread;
    private Handler worker;
    private volatile Session active;
    MeasurementCamera(Context c){
        context=c.getApplicationContext();cameras=context.getSystemService(CameraManager.class);sensors=context.getSystemService(SensorManager.class);

    }
    boolean allowed(){return context.checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED;}
    void start(Callback cb){start(false,cb);}
    void startMagnetic(Callback cb){start(true,cb);}
    private void start(boolean magnetic,Callback cb){
        stop();
        if(!allowed()){cb.update(MonitorInstruments.status("Permission required"));return;}
        ensureWorker();Session s=new Session(magnetic,cb);active=s;worker.post(s::open);
    }
    void stop(){
        Session s=active;active=null;
        if(s!=null){s.cancelled=true;worker.postAtFrontOfQueue(s::close);}
    }
    private void ensureWorker(){
        if(worker!=null)return;
        thread=new HandlerThread("mnml-optical-measurement");
        thread.start();worker=new Handler(thread.getLooper());
    }
    void destroy(){stop();if(thread!=null)thread.quitSafely();}
    static void put(JSONObject o,String k,Object v){MonitorInstruments.put(o,k,v);}
    static JSONArray array(double[] values){JSONArray a=new JSONArray();if(values!=null)for(double v:values)a.put(Double.isFinite(v)?v:JSONObject.NULL);return a;}
    final class Session implements SensorEventListener {
        final Callback callback;
        final boolean magnetic;
        float[] cameraRotation,intrinsics,distortion;
        Rect preCorrection;
        long magneticTimestamp,gyroAt;
        boolean realtimeTimestamps;
        double[] scaledK;
        Rect sensorCrop;
        boolean distortionOff;
        Sensor magnetometer;
        double[] magneticVector;
        long magneticAt;
        int magneticAccuracy;
        boolean magnetSaturated;
        long frameCount;

        final CameraMeasurements.Pulse optical=new CameraMeasurements.Pulse();
        volatile boolean cancelled;
        CameraDevice device;
        CameraCaptureSession capture;
        ImageReader reader;
        long firstFrame=-1,lastFrame=-1,lastPublish,lastMotion,lastEstimate,lastExposure,previousExposure;
        boolean motionSensor,exposureLocked,canLockExposure,completed;
        final Runnable timeout;
        Session(boolean magnetic,Callback cb){this.magnetic=magnetic;callback=cb;timeout=()->{if(!cancelled&&!completed)fail(magnetic?"Scan timed out":"Insufficient optical signal");};}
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
                    if(facing==null||facing!=CameraCharacteristics.LENS_FACING_BACK)continue;
                    if(!magnetic&&!Boolean.TRUE.equals(c.get(CameraCharacteristics.FLASH_INFO_AVAILABLE)))continue;
                    if(magnetic&&(c.get(CameraCharacteristics.LENS_INTRINSIC_CALIBRATION)==null||c.get(CameraCharacteristics.LENS_POSE_ROTATION)==null))continue;
                    chosen=id;info=c;break;
                }
                if(chosen==null){fail(magnetic?"Calibrated rear camera unavailable":"Rear camera with torch required");return;}
                canLockExposure=Boolean.TRUE.equals(info.get(CameraCharacteristics.CONTROL_AE_LOCK_AVAILABLE));
                StreamConfigurationMap map=info.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
                Size[] sizes=map==null?null:map.getOutputSizes(ImageFormat.YUV_420_888);
                if(sizes==null||sizes.length==0){fail("Camera unavailable");return;}
                Size size=Arrays.stream(sizes).filter(x->x.getWidth()>=160&&x.getHeight()>=120&&x.getWidth()<=640&&x.getHeight()<=480).min(java.util.Comparator.comparingLong(x->Math.abs((long)x.getWidth()*x.getHeight()-320L*240))).orElse(null);
                if(size==null){fail("Low-resolution camera unavailable");return;}
                if(magnetic){
                    if(sensors==null){fail("Magnetometer unavailable");return;}
                    magnetometer=sensors.getDefaultSensor(Sensor.TYPE_MAGNETIC_FIELD);
                    if(magnetometer==null){fail("Magnetometer unavailable");return;}
                    Integer reference=info.get(CameraCharacteristics.LENS_POSE_REFERENCE);
                    if(reference!=null&&reference==CameraCharacteristics.LENS_POSE_REFERENCE_UNDEFINED){fail("Camera calibration unavailable");return;}
                    cameraRotation=info.get(CameraCharacteristics.LENS_POSE_ROTATION);
                    intrinsics=info.get(CameraCharacteristics.LENS_INTRINSIC_CALIBRATION);
                    if(cameraRotation==null||cameraRotation.length!=4||intrinsics==null||intrinsics.length!=5||!Float.isFinite(intrinsics[0])||!Float.isFinite(intrinsics[1])||intrinsics[0]<=0||intrinsics[1]<=0){fail("Camera calibration unavailable");return;}
                    int[] modes=info.get(CameraCharacteristics.DISTORTION_CORRECTION_AVAILABLE_MODES);
                    distortionOff=modes!=null&&Arrays.stream(modes).anyMatch(v->v==CaptureRequest.DISTORTION_CORRECTION_MODE_OFF);
                    // Intrinsics are in the pre-correction active array. Use
                    // the pre-correction coordinate system where available, keeping the crop
                    // consistent with the calibrated coordinate system.
                    sensorCrop=info.get(distortionOff?CameraCharacteristics.SENSOR_INFO_PRE_CORRECTION_ACTIVE_ARRAY_SIZE:CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE);
                    Rect pre=info.get(CameraCharacteristics.SENSOR_INFO_PRE_CORRECTION_ACTIVE_ARRAY_SIZE);
                    preCorrection=pre;
                    distortion=distortionOff?info.get(CameraCharacteristics.LENS_DISTORTION):null;
                    Integer timeSource=info.get(CameraCharacteristics.SENSOR_INFO_TIMESTAMP_SOURCE);
                    realtimeTimestamps=timeSource!=null&&timeSource==CameraCharacteristics.SENSOR_INFO_TIMESTAMP_SOURCE_REALTIME;
                    if(sensorCrop==null||pre==null||!distortionOff&&!sensorCrop.equals(pre)){fail("Camera calibration unavailable");return;}
                    if(!sensors.registerListener(this,magnetometer,SensorManager.SENSOR_DELAY_GAME,worker)){fail("Magnetometer unavailable");return;}
                    scaledK=scaledIntrinsics(sensorCrop,size.getWidth(),size.getHeight());
                }
                reader=ImageReader.newInstance(size.getWidth(),size.getHeight(),ImageFormat.YUV_420_888,3);
                reader.setOnImageAvailableListener(this::frame,worker);
                boolean gyro=false;
                if(sensors!=null){for(int type:new int[]{Sensor.TYPE_LINEAR_ACCELERATION,Sensor.TYPE_GYROSCOPE}){
                    Sensor sensor=sensors.getDefaultSensor(type);
                    if(sensor!=null){boolean ok=sensors.registerListener(this,sensor,SensorManager.SENSOR_DELAY_GAME,worker);motionSensor|=ok;if(type==Sensor.TYPE_GYROSCOPE)gyro=ok;}
                }}
                if(magnetic&&!gyro){fail("Gyroscope unavailable");return;}
                worker.postDelayed(timeout,magnetic?180000:35000);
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
                b.set(CaptureRequest.FLASH_MODE,magnetic?CaptureRequest.FLASH_MODE_OFF:CaptureRequest.FLASH_MODE_TORCH);
                if(magnetic){
                    b.set(CaptureRequest.SCALER_CROP_REGION,sensorCrop);
                    if(distortionOff)b.set(CaptureRequest.DISTORTION_CORRECTION_MODE,CaptureRequest.DISTORTION_CORRECTION_MODE_OFF);
                    b.set(CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE,CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE_OFF);
                    b.set(CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE,CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE_OFF);
                }
                if(canLockExposure)b.set(CaptureRequest.CONTROL_AE_LOCK,lock);
                capture.setRepeatingRequest(b.build(),new CameraCaptureSession.CaptureCallback(){
                    @Override public void onCaptureCompleted(CameraCaptureSession s,CaptureRequest req,TotalCaptureResult result){
                        Long exposure=result.get(CaptureResult.SENSOR_EXPOSURE_TIME);Integer iso=result.get(CaptureResult.SENSOR_SENSITIVITY);
                        if(magnetic){
                            Rect crop=result.get(CaptureResult.SCALER_CROP_REGION);
                            if(crop!=null&&reader!=null)scaledK=scaledIntrinsics(crop,reader.getWidth(),reader.getHeight());
                        }
                        if(exposure!=null&&iso!=null&&exposure>0&&iso>0){
                            long product=exposure*iso;
                            if(previousExposure>0&&Math.abs(product/(double)previousExposure-1)>.15)lastExposure=SystemClock.elapsedRealtime();
                            previousExposure=product;
                        }
                    }
                },worker);
            }catch(Exception e){fail("Camera unavailable");}
        }
        double[] scaledIntrinsics(Rect crop,int w,int h){
            double cw=crop.width(),ch=crop.height(),left=crop.left,top=crop.top;
            if(cw/ch>w/(double)h){double n=ch*w/h;left+=(cw-n)/2;cw=n;}
            else{double n=cw*h/w;top+=(ch-n)/2;ch=n;}
            return new double[]{intrinsics[0]*w/cw,intrinsics[1]*h/ch,(intrinsics[2]+preCorrection.left-left)*w/cw,(intrinsics[3]+preCorrection.top-top)*h/ch,intrinsics[4]*w/cw};
        }
        @Override public void onSensorChanged(SensorEvent event){
            if(event.values.length<3)return;
            if(event.sensor.getType()==Sensor.TYPE_MAGNETIC_FIELD){
                magneticVector=new double[]{event.values[0],event.values[1],event.values[2]};
                magneticAt=SystemClock.elapsedRealtime();magneticTimestamp=event.timestamp;magneticAccuracy=event.accuracy;
                double max=event.sensor.getMaximumRange();magnetSaturated=max>0&&Arrays.stream(magneticVector).anyMatch(v->Math.abs(v)>=max*.95);
                return;
            }double n=Math.sqrt(event.values[0]*event.values[0]+event.values[1]*event.values[1]+event.values[2]*event.values[2]);
            if(event.sensor.getType()==Sensor.TYPE_GYROSCOPE&&Double.isFinite(n))gyroAt=SystemClock.elapsedRealtime();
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
                if(lastFrame>0&&nanos-lastFrame<(magnetic?300000000L:30000000L))return;
                lastFrame=nanos;
                boolean moving=lastMotion>0&&now-lastMotion<500||lastExposure>0&&now-lastExposure<500;
                if(magnetic)readMagnetic(image,t,now,moving);else readPulse(image,t,now,moving);
            }catch(IllegalStateException ignored){}catch(RuntimeException e){fail("Camera interrupted");}
        }
        void readMagnetic(Image image,double t,long now,boolean moving){
            int w=image.getWidth(),h=image.getHeight();
            int dw=Math.min(w,320),dh=Math.max(1,(int)Math.round(h*dw/(double)w));
            byte[] gray=new byte[dw*dh];Image.Plane plane=image.getPlanes()[0];
            ByteBuffer data=plane.getBuffer();int stride=plane.getRowStride(),pixel=plane.getPixelStride();
            for(int y=0;y<dh;y++)for(int x=0;x<dw;x++){
                int j=(y*h/dh)*stride+(x*w/dw)*pixel;
                gray[y*dw+x]=j<data.limit()?data.get(j):0;
            }
            JSONObject o=MonitorInstruments.status(t<1.5?"Preparing camera":moving?"Hold steady":"Scan marker");
            put(o,"width",dw);put(o,"height",dh);put(o,"preview",Base64.encodeToString(gray,Base64.NO_WRAP));
            double[] k=scaledK.clone();for(int i:new int[]{0,2,4})k[i]*=dw/(double)w;for(int i:new int[]{1,3})k[i]*=dh/(double)h;
            put(o,"intrinsics",array(k));if(distortion!=null&&distortion.length==5){double[] d=new double[5];for(int i=0;i<5;i++)d[i]=distortion[i];put(o,"distortion",array(d));}
            double[] q=new double[4];for(int i=0;i<4;i++)q[i]=cameraRotation[i];put(o,"rotation",array(q));
            // Use slow, stationary observations, rather than assuming camera
            // and sensor clocks share a hardware time base on every phone.
            if(t>=1.5&&!moving&&gyroAt>0&&now-gyroAt<=250&&!magnetSaturated&&magneticVector!=null&&now-magneticAt<=150&&magneticAccuracy>=1&&(!realtimeTimestamps||Math.abs(image.getTimestamp()-magneticTimestamp)<=150000000L)){
                put(o,"magnetic",array(magneticVector));put(o,"sample",++frameCount);
            }else if(magnetSaturated)put(o,"state","Magnetometer saturated");
            else if(t>=1.5&&magneticAccuracy<1)put(o,"state","Magnetometer accuracy low");
            emit(o);Arrays.fill(gray,(byte)0);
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
        void complete(CameraMeasurements.Result r){
            if(!live())return;completed=true;JSONObject o=MonitorInstruments.status("Measurement complete");put(o,"done",true);put(o,"rate",r.rate);put(o,"cycles",r.cycles);put(o,"span",r.span);put(o,"motionSensor",motionSensor);put(o,"times",array(r.times));put(o,"trace",array(r.trace));put(o,"markers",array(r.markers));emit(o);close();
        }
        void close(){
            worker.removeCallbacks(timeout);if(sensors!=null)sensors.unregisterListener(this);
            if(capture!=null){try{capture.stopRepeating();capture.abortCaptures();}catch(Exception ignored){}capture.close();capture=null;}
            if(device!=null){device.close();device=null;}
            if(reader!=null){reader.setOnImageAvailableListener(null,null);reader.close();reader=null;}
            optical.clear();
        }
    }
}
