package local.pea.preview;
import android.Manifest;
import android.app.Activity;
import android.content.Context;
import android.content.pm.PackageManager;
import android.hardware.camera2.*;
import android.location.*;
import android.media.*;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.nfc.*;
import android.os.*;
import android.telephony.*;
import android.view.*;
import org.json.*;
import java.util.*;

/** Foreground selected API streams. Latest values only; no recordings or identifiers. */
final class MonitorStreams {
    private final Activity activity;
    private final Context context;
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final ArrayList<Spec> specs=new ArrayList<>();
    private Spec active;
    private volatile int generation;
    private long time=-1,samples;
    private boolean cameraRunning,cameraOnce,cameraComplete;
    private int cameraRequest;
    private long latestCameraFrame=-1,minimumSampleFrame=-1;
    private Double value;
    private JSONObject fields,visual;
    private String state="Waiting";
    private Runnable cleanup=()->{},outputAction=()->{};
    private final java.util.concurrent.ExecutorService audioExecutor=java.util.concurrent.Executors.newSingleThreadExecutor(r->{Thread t=new Thread(r,"mnml-sensor-audio");t.setDaemon(true);return t;});
    private static final class Spec {
        final int id;final String key,name,kind,permission,unit,option;final int mode;
        Spec(int id,String key,String name,String kind,String permission,String unit,String option,int mode){this.id=id;this.key=key;this.name=name;this.kind=kind;this.permission=permission;this.unit=unit;this.option=option;this.mode=mode;}
    }
    MonitorStreams(Context c){activity=(Activity)c;context=c.getApplicationContext();}
    private static void put(JSONObject j,String k,Object v){try{j.put(k,v==null?JSONObject.NULL:v);}catch(JSONException ignored){}}
    private boolean feature(String f){return context.getPackageManager().hasSystemFeature(f);}
    private void add(String key,String name,String kind,String perm,String unit,String option,int mode){specs.add(new Spec(-100-specs.size(),key,name,kind,perm,unit,option,mode));}
    void inventory(){
        stop();specs.clear();
        if(feature(PackageManager.FEATURE_LOCATION_GPS)){
            add("gnss_position","GNSS position","gnss",Manifest.permission.ACCESS_FINE_LOCATION,"","position",1);
            add("gnss_receiver","GNSS Receiver","gnss",Manifest.permission.ACCESS_FINE_LOCATION,"","receiver",1);
            String[] names={"GPS L1/L5","GLONASS","BeiDou","QZSS","Galileo E1/E5a","NavIC"};
            int[] codes={1,3,5,4,6,7};
            for(int i=0;i<names.length;i++)add("gnss_constellation_"+codes[i],names[i],"gnss",Manifest.permission.ACCESS_FINE_LOCATION,"dB-Hz",String.valueOf(codes[i]),1);
            add("gnss_raw","GNSS Raw Measurements","gnss",Manifest.permission.ACCESS_FINE_LOCATION,"","raw",1);
            add("gnss_clock","GNSS Clock","gnss",Manifest.permission.ACCESS_FINE_LOCATION,"ns/s","clock",1);
            add("gnss_navigation","GNSS Navigation Messages","gnss",Manifest.permission.ACCESS_FINE_LOCATION,"","nav",3);
        }
        if(feature(PackageManager.FEATURE_MICROPHONE)){
            add("microphone","Microphone","audio",Manifest.permission.RECORD_AUDIO,"dBFS","-1",0);
            AudioManager am=context.getSystemService(AudioManager.class);
            if(am!=null)for(AudioDeviceInfo d:am.getDevices(AudioManager.GET_DEVICES_INPUTS))if(d.getType()==AudioDeviceInfo.TYPE_BUILTIN_MIC)add("microphone_route_"+d.getId(),"Microphone route "+d.getId(),"audio",Manifest.permission.RECORD_AUDIO,"dBFS",String.valueOf(d.getId()),0);
        }
        if(feature(PackageManager.FEATURE_FINGERPRINT)){
            add("fingerprint_readiness","Fingerprint reader","fingerprint",null,"","",3);
            add("fingerprint_acquisition","Fingerprint acquisition","fingerprint_acquisition",null,"ms","",3);
        }
        if(feature(PackageManager.FEATURE_FINGERPRINT)||feature("android.hardware.biometrics.face"))
            add("biometric_check","Biometric check","biometric",null,"ms","",3);
        if(feature(PackageManager.FEATURE_CAMERA_ANY)){
            try{
                CameraManager cm=context.getSystemService(CameraManager.class);boolean rear=false;
                for(String id:cm.getCameraIdList()){
                    CameraCharacteristics c=cm.getCameraCharacteristics(id);Integer facing=c.get(CameraCharacteristics.LENS_FACING);
                    boolean back=facing!=null&&facing==CameraCharacteristics.LENS_FACING_BACK;
                    String name=back?"Rear camera":facing!=null&&facing==CameraCharacteristics.LENS_FACING_FRONT?"Front camera":"Camera "+id;
                    add("camera_"+id,name,"camera",Manifest.permission.CAMERA,"ms",id+":exposure",0);
                    android.hardware.camera2.params.StreamConfigurationMap streamMap=c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
                    if(streamMap!=null&&streamMap.getOutputSizes(android.graphics.ImageFormat.YUV_420_888)!=null)
                        add("camera_luma_"+id,name+" image","camera",Manifest.permission.CAMERA,"DN",id+":luma",0);

                    int[] faces=c.get(CameraCharacteristics.STATISTICS_INFO_AVAILABLE_FACE_DETECT_MODES);
                    if(facing!=null&&facing==CameraCharacteristics.LENS_FACING_FRONT)
                        add("camera_sync_front","Front camera synchronization","snapshot_camera",Manifest.permission.CAMERA,"ms",id+":sync",3);
                    if(facing!=null&&facing==CameraCharacteristics.LENS_FACING_FRONT&&faces!=null&&(contains(faces,CameraMetadata.STATISTICS_FACE_DETECT_MODE_SIMPLE)||contains(faces,CameraMetadata.STATISTICS_FACE_DETECT_MODE_FULL)))
                        add("face_geometry_"+id,"Face detection","snapshot_camera",Manifest.permission.CAMERA,"",""+id+":face",3);
                    if(back&&!rear){rear=true;
                        add("camera_exposure","Camera Exposure Meter","camera",Manifest.permission.CAMERA,"ms",id+":exposure",0);
                        add("camera_focus","Camera Autofocus Telemetry","camera",Manifest.permission.CAMERA,"m⁻¹",id+":focus",0);
                        add("camera_timestamp","Camera Timestamp","camera",Manifest.permission.CAMERA,"ms",id+":time",0);
                        add("camera_ois","Optical Image Stabilization","camera",Manifest.permission.CAMERA,"",id+":ois",1);
                        List<CaptureResult.Key<?>> keys=c.getAvailableCaptureResultKeys();
                        if(keys!=null&&keys.contains(CaptureResult.STATISTICS_SCENE_FLICKER))
                            add("scene_flicker","Scene flicker","snapshot_camera",Manifest.permission.CAMERA,"Hz",id+":flicker",3);
                        int[] modes=c.get(CameraCharacteristics.STATISTICS_INFO_AVAILABLE_OIS_DATA_MODES);
                        if(modes!=null&&contains(modes,CameraMetadata.STATISTICS_OIS_DATA_MODE_ON))
                            add("ois_displacement","OIS displacement","snapshot_camera",Manifest.permission.CAMERA,"px",id+":ois_samples",3);
                        add("camera_sync_measurement","Camera synchronization","snapshot_camera",Manifest.permission.CAMERA,"ms",id+":sync",3);
                        android.hardware.camera2.params.StreamConfigurationMap configs=c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP);
                        int[] capabilities=c.get(CameraCharacteristics.REQUEST_AVAILABLE_CAPABILITIES);
                        if(configs!=null&&capabilities!=null&&contains(capabilities,CameraMetadata.REQUEST_AVAILABLE_CAPABILITIES_RAW)&&configs.getOutputSizes(android.graphics.ImageFormat.RAW_SENSOR)!=null)
                            add("raw_optical_sample","Raw optical sample","snapshot_camera",Manifest.permission.CAMERA,"DN",id+":raw_channels",3);
                        if(keys!=null&&keys.contains(CaptureResult.COLOR_CORRECTION_GAINS))
                            add("camera_white_balance","Camera white balance","snapshot_camera",Manifest.permission.CAMERA,"",id+":awb",3);

                    }
                }
            }catch(RuntimeException|CameraAccessException ignored){}
        }
        if(feature(PackageManager.FEATURE_WIFI)){
            add("wifi_scan","Wi-Fi scan","wifi",Manifest.permission.ACCESS_FINE_LOCATION,"","scan",1);
            if(feature(PackageManager.FEATURE_WIFI_RTT))add("wifi_rtt","Wi-Fi RTT","wifi",Manifest.permission.ACCESS_FINE_LOCATION,"m","rtt",1);
            if(feature(PackageManager.FEATURE_WIFI_AWARE))add("wifi_aware","Wi-Fi Aware","aware",Build.VERSION.SDK_INT>=33?Manifest.permission.NEARBY_WIFI_DEVICES:Manifest.permission.ACCESS_FINE_LOCATION,"","",3);
            if(feature(PackageManager.FEATURE_WIFI_DIRECT))add("wifi_direct","Wi-Fi Direct","direct",Build.VERSION.SDK_INT>=33?Manifest.permission.NEARBY_WIFI_DEVICES:Manifest.permission.ACCESS_FINE_LOCATION,"","",1);
        }
        if(feature(PackageManager.FEATURE_BLUETOOTH))add("bluetooth_classic","Bluetooth Classic","classic",Build.VERSION.SDK_INT>=31?Manifest.permission.BLUETOOTH_SCAN:Manifest.permission.ACCESS_FINE_LOCATION,"dBm","",3);
        if(feature(PackageManager.FEATURE_BLUETOOTH_LE))add("ble","Bluetooth LE","ble",Build.VERSION.SDK_INT>=31?Manifest.permission.BLUETOOTH_SCAN:Manifest.permission.ACCESS_FINE_LOCATION,"dBm","",3);
        if(feature(PackageManager.FEATURE_TELEPHONY))add("cellular","Cellular Modem","cellular",Manifest.permission.ACCESS_FINE_LOCATION,"dBm","",1);
        if(feature(PackageManager.FEATURE_NFC))add("nfc","NFC","nfc",null,"","",3);
        if(feature(PackageManager.FEATURE_TOUCHSCREEN)){
            add("touch_position","Touchscreen","touch",null,"px","position",3);
            add("touch_pressure","Touch Pressure","touch",null,"","pressure",3);
            add("touch_major","Touch Major Axis","touch",null,"px","major",3);
            add("touch_minor","Touch Minor Axis","touch",null,"px","minor",3);
            add("touch_orientation","Touch Orientation","touch",null,"rad","orientation",3);
            add("touch_tool","Touch Tool Type","touch",null,"","tool",3);
        }
        add("hardware_keys","Hardware Keys","keys",null,"","",3);
        if(feature(PackageManager.FEATURE_USB_HOST))add("usb_host","USB Host","usb",null,"","host",1);
        if(feature(PackageManager.FEATURE_USB_ACCESSORY))add("usb_accessory","USB Accessory","usb",null,"","accessory",1);
        add("interactive_state","Interactive state","interactive",null,"boolean","",1);
        add("charging_state","Charging state","charging",null,"","",1);
        add("display_timing","Display timing","display",null,"ms","",0);
        if(feature(PackageManager.FEATURE_CAMERA_FLASH))add("flashlight","LED Flashlight","flashlight",Manifest.permission.CAMERA,"","",1);
        Vibrator vibrator=context.getSystemService(Vibrator.class);
        if(vibrator!=null&&vibrator.hasVibrator())add("haptic_response","Haptic response","haptic",null,"m/s²","",1);
        add("thermal_status","Thermal status","thermal",null,"","",1);
        if(Build.VERSION.SDK_INT>=30)add("thermal_headroom","Thermal headroom","thermal",null,"","headroom",1);
    }
    private static boolean contains(int[] array,int value){for(int v:array)if(v==value)return true;return false;}
    private static boolean isCamera(Spec s){return s.kind.equals("camera")||s.kind.equals("snapshot_camera");}
    private static boolean single(Spec s){return s.kind.equals("fingerprint")||s.kind.equals("biometric")||s.kind.equals("fingerprint_acquisition");}
    private Spec find(int id){for(Spec s:specs)if(s.id==id)return s;return null;}
    String permission(int id){Spec s=find(id);if(s==null)return null;if((s.kind.equals("ble")||s.kind.equals("classic"))&&Build.VERSION.SDK_INT>=31&&context.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)!=PackageManager.PERMISSION_GRANTED)return Manifest.permission.BLUETOOTH_CONNECT;if(s.option.equals("rtt")&&Build.VERSION.SDK_INT>=33&&context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)==PackageManager.PERMISSION_GRANTED&&context.checkSelfPermission(Manifest.permission.NEARBY_WIFI_DEVICES)!=PackageManager.PERMISSION_GRANTED)return Manifest.permission.NEARBY_WIFI_DEVICES;return s.permission;}
    boolean permissionNeeded(int id){String p=permission(id);return p!=null&&context.checkSelfPermission(p)!=PackageManager.PERMISSION_GRANTED;}
    boolean running(){return active!=null;}
    void stop(){
        generation++;cameraRequest++;cameraRunning=cameraOnce=cameraComplete=false;active=null;try{cleanup.run();}catch(RuntimeException ignored){}
        cleanup=()->{};outputAction=()->{};time=-1;samples=0;value=null;fields=null;visual=null;state="Waiting";
    }
    private boolean live(int g){return active!=null&&g==generation;}
    private void reading(int g,Double v,JSONObject f,long timestamp){
        if(!live(g))return;if(v!=null&&!Double.isFinite(v))v=null;
        value=v;fields=f;time=timestamp;samples++;state=v==null?"Unavailable":"Reading";
    }
    private void unavailable(int g,String why){if(live(g)){value=null;fields=null;visual=null;time=-1;state=why;}}
    void select(int id){
        stop();Spec s=find(id);if(s==null)return;active=s;int g=generation;
        if(permissionNeeded(id)){state="Permission required";return;}
        if(isCamera(s)){startCamera(s,false);return;}
        if(single(s)){state="Ready to measure";outputAction=()->beginMeasurement(id);return;}

        try{
            switch(s.kind){
                case "gnss":gnss(g,s);break;case "audio":audio(g,s);break;case "camera":camera(g,s);break;case "ble":ble(g);break;
                case "wifi":wifi(g,s);break;case "aware":aware(g);break;case "direct":direct(g);break;case "classic":classic(g);break;case "cellular":cellular(g);break;case "nfc":nfc(g);break;case "thermal":thermal(g,s);break;
                case "interactive":interactive(g);break;case "usb":usb(g,s);break;case "charging":charging(g);break;case "display":display(g);break;case "flashlight":flashlight(g);break;case "haptic":haptic(g);break;
                case "touch":state="Touch the measurement area";break;case "keys":state="Press a hardware key";break;
            }
        }catch(SecurityException ex){unavailable(g,"Permission required");}catch(Exception ex){unavailable(g,"Unavailable");}
    }
    void append(JSONArray out,long now){
        for(Spec s:specs){
            boolean on=s==active;JSONObject row=new JSONObject();put(row,"id",s.id);put(row,"name",s.name);put(row,"type","mnml.sensor."+s.key);put(row,"vendor","Android API");
            put(row,"mode",isCamera(s)?0:s.mode);put(row,"cameraStream",isCamera(s));put(row,"cameraRunning",on&&cameraRunning);put(row,"cameraMeasuring",on&&cameraOnce&&cameraRunning);put(row,"cameraComplete",on&&cameraComplete);put(row,"primary",true);put(row,"apiStream",true);put(row,"permissionNeeded",permissionNeeded(s.id));put(row,"outputTest",s.kind.equals("flashlight")||s.kind.equals("haptic")||single(s)||isCamera(s));put(row,"singleMeasurement",single(s)||on&&isCamera(s)&&cameraComplete);
            put(row,"state",on?state:"Open to measure");put(row,"samples",on?samples:0);
            JSONArray v=null;if(on&&value!=null){v=new JSONArray();v.put((Object)value);}
            put(row,"values",v);put(row,"fields",on?fields:null);put(row,"visual",on?visual:null);put(row,"sampleMs",on&&time>=0?time/1e6:null);put(row,"ageMs",on&&time>=0?Math.max(0,(now-time)/1000000):null);put(row,"unit",s.unit);out.put(row);
        }
    }
    private void startCamera(Spec s,boolean once){
        generation++;cameraRequest++;try{cleanup.run();}catch(RuntimeException ignored){}
        cleanup=()->{};cameraRunning=true;cameraOnce=once;cameraComplete=false;latestCameraFrame=minimumSampleFrame=-1;
        time=-1;value=null;fields=null;visual=null;state=once?"Measuring":"Waiting";
        int g=generation;
        outputAction=()->requestCameraSample(s.id);
        try{
            camera(g,s);
            // Bound startup only. A successful continuous stream has no deadline.
            ui.postDelayed(()->{if(live(g)&&cameraRunning&&time<0){
                if("Waiting".equals(state)||"Measuring".equals(state))state="No measurement received";
                finishMeasurement(g);
            }},8000);
            if(once)cameraDeadline(g,cameraRequest);
        }catch(SecurityException ex){cameraFailure(g,"Permission required");}
        catch(Exception ex){cameraFailure(g,"Unavailable");}
    }
    private void cameraDeadline(int g,int request){
        ui.postDelayed(()->{if(live(g)&&cameraRunning&&cameraOnce&&cameraRequest==request){
            unavailable(g,"No measurement received");finishMeasurement(g);
        }},5000);
    }
    private void requestCameraSample(int id){
        Spec s=active;if(s==null||s.id!=id||!isCamera(s)||permissionNeeded(id)||cameraOnce&&cameraRunning)return;
        if(!cameraRunning){startCamera(s,true);return;}
        cameraOnce=true;cameraComplete=false;cameraRequest++;minimumSampleFrame=latestCameraFrame;
        value=null;fields=null;visual=null;time=-1;state="Measuring";
        cameraDeadline(generation,cameraRequest);
    }
    private void cameraFailure(int g,String why){
        if(!live(g))return;
        unavailable(g,why);finishMeasurement(g);
    }
    private void cameraReading(int g,Double v,JSONObject f,long timestamp){
        if(!live(g))return;
        long frame=f.optLong("Sensor timestamp (ns)",-1);
        if(cameraOnce&&minimumSampleFrame>=0&&frame<=minimumSampleFrame)return;
        reading(g,v,f,timestamp);
        if(cameraOnce&&v!=null&&Double.isFinite(v))finishMeasurement(g);
    }
    private void beginMeasurement(int id){
        Spec s=active;if(s==null||s.id!=id||!single(s)||permissionNeeded(id)||state.equals("Measuring"))return;
        generation++;try{cleanup.run();}catch(RuntimeException ignored){}cleanup=()->{};
        int g=generation;value=null;fields=null;visual=null;time=-1;state="Measuring";
        try{
            if(s.kind.equals("fingerprint"))fingerprint(g);
            else if(s.kind.equals("biometric"))biometric(g);
            else if(s.kind.equals("fingerprint_acquisition"))fingerprintAcquisition(g);
            else{unavailable(g,"Unavailable");finishMeasurement(g);}
        }catch(SecurityException ex){unavailable(g,"Permission required");finishMeasurement(g);}
        catch(Exception ex){unavailable(g,"Unavailable");finishMeasurement(g);}
    }
    private void finishMeasurement(int g){
        if(!live(g))return;
        generation++;if(active!=null&&isCamera(active)){cameraComplete=cameraOnce&&value!=null;cameraRunning=false;cameraOnce=false;}try{cleanup.run();}catch(RuntimeException ignored){}cleanup=()->{};
    }
    @SuppressWarnings("deprecation") // Legacy public read-only fingerprint hardware status.
    private void fingerprint(int g){
        android.hardware.fingerprint.FingerprintManager fm=context.getSystemService(android.hardware.fingerprint.FingerprintManager.class);
        JSONObject f=new JSONObject();boolean detected=fm!=null&&fm.isHardwareDetected();
        put(f,"Reader detected",detected?"Yes":"No");
        put(f,"Enrolled fingerprint available",detected&&fm.hasEnrolledFingerprints()?"Yes":"No");
        put(f,"Raw fingerprint image","Not exposed by Android");
        reading(g,detected?1.0:0.0,f,SystemClock.elapsedRealtimeNanos());finishMeasurement(g);
    }
    @SuppressWarnings("deprecation") // Public modality-specific authentication callbacks; no templates.
    private void fingerprintAcquisition(int g){
        android.hardware.fingerprint.FingerprintManager fm=context.getSystemService(android.hardware.fingerprint.FingerprintManager.class);
        if(fm==null||!fm.isHardwareDetected()||!fm.hasEnrolledFingerprints()){unavailable(g,"Fingerprint unavailable");finishMeasurement(g);return;}
        CancellationSignal cancel=new CancellationSignal();long start=SystemClock.elapsedRealtimeNanos();
        cleanup=cancel::cancel;JSONObject f=new JSONObject();JSONArray events=new JSONArray();
        put(f,"Reader","Fingerprint");put(f,"Result","Waiting for finger");fields=f;
        ui.postDelayed(()->{if(live(g)){put(f,"Result","Timed out");reading(g,(SystemClock.elapsedRealtimeNanos()-start)/1e6,f,SystemClock.elapsedRealtimeNanos());finishMeasurement(g);}},20000);
        fm.authenticate(null,cancel,0,new android.hardware.fingerprint.FingerprintManager.AuthenticationCallback(){
            int helps=0;
            private void event(String label,int code){
                if(events.length()>=32)return;
                JSONObject e=new JSONObject();put(e,"label",label);put(e,"code",code);put(e,"ms",(SystemClock.elapsedRealtimeNanos()-start)/1e6);events.put(e);
                JSONObject v=new JSONObject();put(v,"kind","fingerprint");put(v,"events",events);visual=v;
            }
            @Override public void onAuthenticationHelp(int code,CharSequence message){
                if(!live(g))return;helps++;String label;
                switch(code){
                    case android.hardware.fingerprint.FingerprintManager.FINGERPRINT_ACQUIRED_PARTIAL:label="Partial contact";break;
                    case android.hardware.fingerprint.FingerprintManager.FINGERPRINT_ACQUIRED_INSUFFICIENT:label="Insufficient quality";break;
                    case android.hardware.fingerprint.FingerprintManager.FINGERPRINT_ACQUIRED_IMAGER_DIRTY:label="Reader needs cleaning";break;
                    case android.hardware.fingerprint.FingerprintManager.FINGERPRINT_ACQUIRED_TOO_FAST:label="Movement too fast";break;
                    case android.hardware.fingerprint.FingerprintManager.FINGERPRINT_ACQUIRED_TOO_SLOW:label="Movement too slow";break;
                    default:label="Acquisition feedback";
                }
                event(label,code);put(f,"Latest feedback",label);put(f,"Feedback code",code);put(f,"Feedback callbacks",helps);
            }
            private void result(String result,int code){
                if(!live(g))return;event(result,code);put(f,"Result",result);put(f,"Result code",code);put(f,"Feedback callbacks",helps);
                long t=SystemClock.elapsedRealtimeNanos();reading(g,(t-start)/1e6,f,t);finishMeasurement(g);
            }
            @Override public void onAuthenticationSucceeded(android.hardware.fingerprint.FingerprintManager.AuthenticationResult r){result("Authenticated",0);}
            @Override public void onAuthenticationFailed(){result("Not matched",-1);}
            @Override public void onAuthenticationError(int code,CharSequence msg){result("Authentication ended",code);}
        },ui);
    }
    private void biometric(int g){
        android.hardware.biometrics.BiometricManager bm=context.getSystemService(android.hardware.biometrics.BiometricManager.class);
        if(bm==null){unavailable(g,"Unavailable");finishMeasurement(g);return;}
        int code=Build.VERSION.SDK_INT>=30?bm.canAuthenticate(android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_WEAK):bm.canAuthenticate();
        if(code!=android.hardware.biometrics.BiometricManager.BIOMETRIC_SUCCESS){
            JSONObject f=new JSONObject();put(f,"Availability code",code);fields=f;state="Biometric unavailable";finishMeasurement(g);return;
        }
        CancellationSignal signal=new CancellationSignal();long start=SystemClock.elapsedRealtimeNanos();
        cleanup=signal::cancel;
        android.hardware.biometrics.BiometricPrompt.Builder builder=new android.hardware.biometrics.BiometricPrompt.Builder(activity)
            .setTitle("Biometric reader check").setSubtitle("Local authentication result only")
            .setNegativeButton("Cancel",context.getMainExecutor(),(dialog,which)->{if(live(g)){unavailable(g,"Cancelled");finishMeasurement(g);}});
        if(Build.VERSION.SDK_INT>=30)builder.setAllowedAuthenticators(android.hardware.biometrics.BiometricManager.Authenticators.BIOMETRIC_WEAK);
        ui.postDelayed(()->{if(live(g)){unavailable(g,"Measurement timed out");finishMeasurement(g);}},30000);
        builder.build().authenticate(signal,context.getMainExecutor(),new android.hardware.biometrics.BiometricPrompt.AuthenticationCallback(){
            int failures=0,help=0;
            @Override public void onAuthenticationHelp(int code,CharSequence message){if(live(g))help++;}
            @Override public void onAuthenticationFailed(){if(live(g))failures++;}
            @Override public void onAuthenticationSucceeded(android.hardware.biometrics.BiometricPrompt.AuthenticationResult result){
                if(!live(g))return;long t=SystemClock.elapsedRealtimeNanos();JSONObject f=new JSONObject();put(f,"Result","Authenticated");put(f,"Non-match callbacks",failures);put(f,"Help callbacks",help);put(f,"Modality","Not disclosed by Android");reading(g,(t-start)/1e6,f,t);finishMeasurement(g);
            }
            @Override public void onAuthenticationError(int code,CharSequence message){
                if(!live(g))return;JSONObject f=new JSONObject();put(f,"Authentication error code",code);fields=f;state="Authentication ended";finishMeasurement(g);
            }
        });
    }
    private void gnss(int g,Spec s){
        if(context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){unavailable(g,"Permission required");return;}
        LocationManager lm=context.getSystemService(LocationManager.class);
        if(lm==null||!lm.isProviderEnabled(LocationManager.GPS_PROVIDER)){unavailable(g,"Enable device location");return;}
        LocationListener loc=l->{
            if(!live(g)||!s.option.equals("position"))return;
            JSONObject f=new JSONObject();put(f,"Latitude (deg)",l.getLatitude());put(f,"Longitude (deg)",l.getLongitude());
            if(l.hasAltitude())put(f,"Ellipsoidal altitude (m)",l.getAltitude());
            if(l.hasAccuracy())put(f,"Horizontal accuracy (m)",l.getAccuracy());
            if(l.hasSpeed())put(f,"Ground speed (m/s)",l.getSpeed());
            if(l.hasBearing())put(f,"Course (deg)",l.getBearing());
            reading(g,l.getLatitude(),f,l.getElapsedRealtimeNanos());
        };
        GnssStatus.Callback status=new GnssStatus.Callback(){@Override public void onSatelliteStatusChanged(GnssStatus st){
            if(!live(g))return;int used=0;for(int i=0;i<st.getSatelliteCount();i++)if(st.usedInFix(i))used++;
            JSONObject f=new JSONObject();put(f,"Satellites",st.getSatelliteCount());put(f,"Used in fix",used);
            JSONObject graph=new JSONObject();put(graph,"kind","sky");JSONArray points=new JSONArray();
            for(int i=0;i<st.getSatelliteCount()&&i<128;i++){JSONObject q=new JSONObject();put(q,"azimuth",st.getAzimuthDegrees(i));put(q,"elevation",st.getElevationDegrees(i));put(q,"cn0",st.getCn0DbHz(i));put(q,"used",st.usedInFix(i));put(q,"constellation",st.getConstellationType(i));points.put(q);}
            put(graph,"points",points);visual=graph;reading(g,(double)st.getSatelliteCount(),f,SystemClock.elapsedRealtimeNanos());
        }};
        GnssMeasurementsEvent.Callback raw=new GnssMeasurementsEvent.Callback(){@Override public void onGnssMeasurementsReceived(GnssMeasurementsEvent e){
            if(!live(g))return;JSONObject f=new JSONObject();GnssClock c=e.getClock();Double head=null;
            if(s.option.equals("clock")){
                if(c.hasDriftNanosPerSecond())head=c.getDriftNanosPerSecond();
                if(c.hasBiasNanos())put(f,"Receiver clock bias (ns)",c.getBiasNanos());
                if(c.hasBiasUncertaintyNanos())put(f,"Clock bias uncertainty (ns)",c.getBiasUncertaintyNanos());
                if(c.hasDriftUncertaintyNanosPerSecond())put(f,"Drift uncertainty (ns/s)",c.getDriftUncertaintyNanosPerSecond());
                put(f,"Clock discontinuities",c.getHardwareClockDiscontinuityCount());
            }else{
                int count=0,adr=0;double sum=0;StringJoiner bands=new StringJoiner(", ");TreeSet<Long> freq=new TreeSet<>();
                for(GnssMeasurement m:e.getMeasurements()){
                    if(!s.option.equals("raw")&&m.getConstellationType()!=Integer.parseInt(s.option))continue;
                    count++;sum+=m.getCn0DbHz();if((m.getAccumulatedDeltaRangeState()&GnssMeasurement.ADR_STATE_VALID)!=0)adr++;
                    if(m.hasCarrierFrequencyHz())freq.add(Math.round(m.getCarrierFrequencyHz()/1000.0));
                    if(count==1){
                        put(f,"First signal C/N₀ (dB-Hz)",m.getCn0DbHz());
                        if(Build.VERSION.SDK_INT>=30&&m.hasBasebandCn0DbHz())put(f,"Baseband C/N0 (dB-Hz)",m.getBasebandCn0DbHz());
                        if(m.hasCarrierFrequencyHz())put(f,"Carrier frequency (Hz)",m.getCarrierFrequencyHz());
                        put(f,"GNSS state",m.getState());put(f,"Received satellite time uncertainty (ns)",m.getReceivedSvTimeUncertaintyNanos());
                        if((m.getAccumulatedDeltaRangeState()&GnssMeasurement.ADR_STATE_VALID)!=0)put(f,"ADR uncertainty (m)",m.getAccumulatedDeltaRangeUncertaintyMeters());
                        put(f,"First signal constellation",m.getConstellationType());
                        put(f,"First signal SVID",m.getSvid());put(f,"Range rate (m/s)",m.getPseudorangeRateMetersPerSecond());
                        put(f,"Range rate uncertainty (m/s)",m.getPseudorangeRateUncertaintyMetersPerSecond());put(f,"ADR state",m.getAccumulatedDeltaRangeState());
                        if((m.getAccumulatedDeltaRangeState()&GnssMeasurement.ADR_STATE_VALID)!=0)put(f,"Accumulated delta range (m)",m.getAccumulatedDeltaRangeMeters());
                    }
                }
                for(long v:freq)bands.add(String.valueOf(v/1000.0));
                put(f,"Signal observations",count);put(f,"Valid ADR observations",adr);put(f,"Carrier frequencies (MHz)",bands.toString());
                if(s.option.equals("raw"))head=(double)count;else if(count>0)head=sum/count;
            }
            reading(g,head,f,SystemClock.elapsedRealtimeNanos());
        }};
        GnssNavigationMessage.Callback nav=new GnssNavigationMessage.Callback(){@Override public void onGnssNavigationMessageReceived(GnssNavigationMessage m){
            if(!live(g))return;JSONObject f=new JSONObject();put(f,"Message type",m.getType());put(f,"Status",m.getStatus());put(f,"Message bytes",m.getData().length);reading(g,(double)(samples+1),f,SystemClock.elapsedRealtimeNanos());
        }};
        cleanup=()->{try{lm.removeUpdates(loc);}catch(RuntimeException ignored){}try{lm.unregisterGnssStatusCallback(status);}catch(RuntimeException ignored){}try{lm.unregisterGnssMeasurementsCallback(raw);}catch(RuntimeException ignored){}try{lm.unregisterGnssNavigationMessageCallback(nav);}catch(RuntimeException ignored){}};
        boolean ok=s.option.equals("position")?true:s.option.equals("receiver")?lm.registerGnssStatusCallback(status,ui):s.option.equals("nav")?lm.registerGnssNavigationMessageCallback(nav,ui):lm.registerGnssMeasurementsCallback(raw,ui);
        if(!ok){unavailable(g,"Unavailable");return;}lm.requestLocationUpdates(LocationManager.GPS_PROVIDER,1000,0,loc,Looper.getMainLooper());
    }
    private void audio(int g,Spec spec){
        final int requested=Integer.parseInt(spec.option);AudioManager am=context.getSystemService(AudioManager.class);
        audioExecutor.execute(()->{
            AudioRecord ar=null;
            try{
                if(g!=generation)return;
                if(context.checkSelfPermission(Manifest.permission.RECORD_AUDIO)!=PackageManager.PERMISSION_GRANTED){ui.post(()->unavailable(g,"Permission required"));return;}
                boolean unprocessed=am!=null&&"true".equals(am.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED));
                int rate=48000,mask=AudioFormat.CHANNEL_IN_MONO,min=AudioRecord.getMinBufferSize(rate,mask,AudioFormat.ENCODING_PCM_16BIT);
                if(min<=0)throw new IllegalStateException();
                ar=new AudioRecord.Builder().setAudioSource(unprocessed?MediaRecorder.AudioSource.UNPROCESSED:MediaRecorder.AudioSource.MIC).setAudioFormat(new AudioFormat.Builder().setSampleRate(rate).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(mask).build()).setBufferSizeInBytes(Math.max(min,rate/2)).build();
                if(requested>=0){boolean accepted=false;for(AudioDeviceInfo d:am.getDevices(AudioManager.GET_DEVICES_INPUTS))if(d.getId()==requested&&d.getType()==AudioDeviceInfo.TYPE_BUILTIN_MIC)accepted=ar.setPreferredDevice(d);if(!accepted)throw new IllegalStateException();}
                if(g!=generation)return;ar.startRecording();
                short[] b=new short[2048];double square=0;int nTotal=0,peak=0;
                while(g==generation){
                    int n=ar.read(b,0,b.length,AudioRecord.READ_NON_BLOCKING);if(n<0)throw new IllegalStateException();if(n==0){Thread.sleep(8);continue;}
                    int lastPcm=b[n-1];for(int i=0;i<n;i++){int v=b[i];square+=(double)v*v;peak=Math.max(peak,Math.abs(v));}nTotal+=n;Arrays.fill(b,(short)0);
                    if(nTotal>=rate/4){
                        final double rms=20*Math.log10(Math.max(1e-12,Math.sqrt(square/nTotal)/32768.0));
                        JSONObject f=new JSONObject();put(f,"Latest PCM code (DN)",lastPcm);put(f,"Sample rate (Hz)",ar.getSampleRate());put(f,"Peak (dBFS)",20*Math.log10(Math.max(1e-12,peak/32768.0)));put(f,"Source",unprocessed?"UNPROCESSED":"MIC");
                        AudioDeviceInfo route=ar.getRoutedDevice();if(route!=null){put(f,"Route",route.getId());if(requested>=0&&route.getId()!=requested)throw new IllegalStateException();}
                        try{List<MicrophoneInfo> ms=ar.getActiveMicrophones();put(f,"Declared active microphones",ms.size());StringJoiner mapping=new StringJoiner("; ");for(MicrophoneInfo m:ms)mapping.add(m.getId()+": "+m.getChannelMapping());put(f,"Channel mapping",mapping.toString());}catch(Exception ignored){}
                        long t=SystemClock.elapsedRealtimeNanos();ui.post(()->reading(g,rms,f,t));square=0;nTotal=0;peak=0;
                    }
                }
            }catch(SecurityException e){ui.post(()->unavailable(g,"Permission required"));}catch(Exception e){ui.post(()->unavailable(g,"Unavailable"));}
            finally{if(ar!=null){try{ar.stop();}catch(RuntimeException ignored){}ar.release();}}
        });
    }
    private void camera(int g,Spec s)throws Exception{
        if(context.checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED){cameraFailure(g,"Permission required");return;}
        String[] parts=s.option.split(":");String id=parts[0],metric=parts[1];
        CameraManager cm=context.getSystemService(CameraManager.class);CameraCharacteristics c=cm.getCameraCharacteristics(id);
        boolean rawChannels=metric.equals("raw_channels");
        boolean faceMode=metric.equals("face"),previewMode=metric.equals("luma");
        int format=rawChannels?android.graphics.ImageFormat.RAW_SENSOR:android.graphics.ImageFormat.YUV_420_888;
        android.util.Size[] sizes=c.get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP).getOutputSizes(format);
        if(sizes==null||sizes.length==0){cameraFailure(g,"Unavailable");return;}
        Arrays.sort(sizes,Comparator.comparingLong(z->(long)z.getWidth()*z.getHeight()));android.util.Size sz=sizes[0];
        if(faceMode||previewMode)for(android.util.Size z:sizes)if(z.getWidth()>=320&&z.getHeight()>=240){sz=z;break;}
        ImageReader reader=ImageReader.newInstance(sz.getWidth(),sz.getHeight(),format,rawChannels?2:3);
        CameraDevice[] device={null};CameraCaptureSession[] session={null};long[] last={-1};
        final boolean special=s.kind.equals("snapshot_camera");final long began=SystemClock.elapsedRealtimeNanos();
        final java.util.ArrayDeque<Long> syncTimes=new java.util.ArrayDeque<>();
        final LinkedHashMap<String,Integer> syncCounts=new LinkedHashMap<>();
        final long[] counter={-1},lastThumbnail={-1},lastPaired={-1};
        final LinkedHashMap<Long,JSONObject> faceImages=new LinkedHashMap<>();
        final LinkedHashMap<Long,JSONObject> faceResults=new LinkedHashMap<>(),faceVisuals=new LinkedHashMap<>();
        java.util.function.LongConsumer completeFace=stamp->{
            if(!live(g)||stamp<=lastPaired[0]||!faceImages.containsKey(stamp)||!faceResults.containsKey(stamp))return;
            lastPaired[0]=stamp;
            JSONObject f=faceResults.get(stamp),v=faceVisuals.get(stamp),image=faceImages.get(stamp);
            JSONObject pixels=image.optJSONObject("measurements");
            if(pixels!=null)for(Iterator<String> it=pixels.keys();it.hasNext();){String k=it.next();put(f,k,pixels.opt(k));}
            if(!rawChannels){put(v,"image",image.optString("image"));put(v,"imageGeometry",image.optJSONObject("geometry"));visual=v;}
            double head=faceMode?f.optInt("Detected faces"):rawChannels?f.optDouble("Mean raw code (DN)",Double.NaN):f.optDouble("Mean Y code (DN)",Double.NaN);
            cameraReading(g,Double.isFinite(head)?head:null,f,SystemClock.elapsedRealtimeNanos());
            faceImages.remove(stamp);faceResults.remove(stamp);faceVisuals.remove(stamp);
        };

        android.hardware.SensorManager sm=context.getSystemService(android.hardware.SensorManager.class);
        android.hardware.SensorEventListener syncListener=new android.hardware.SensorEventListener(){
            public void onAccuracyChanged(android.hardware.Sensor sensor,int a){}
            public void onSensorChanged(android.hardware.SensorEvent e){if(!live(g))return;
                syncCounts.put(e.sensor.getName(),syncCounts.getOrDefault(e.sensor.getName(),0)+1);
                syncTimes.addLast(e.timestamp);while(syncTimes.size()>120)syncTimes.removeFirst();
                if("Camera V-Sync 2".equals(e.sensor.getName())&&e.values.length>0)counter[0]=Integer.toUnsignedLong(Float.floatToRawIntBits(e.values[0]));
            }
        };

        reader.setOnImageAvailableListener(r->{
            JSONObject optical=null;
            try(Image image=r.acquireLatestImage()){
                if((faceMode||previewMode)&&image!=null&&live(g)&&SystemClock.elapsedRealtimeNanos()-began>=800000000L&&(lastThumbnail[0]<0||image.getTimestamp()-lastThumbnail[0]>=100000000L)){
                    lastThumbnail[0]=image.getTimestamp();
                    JSONObject thumb=faceThumbnail(image,c);
                    if(thumb!=null){long stamp=image.getTimestamp();faceImages.put(stamp,thumb);while(faceImages.size()>3)faceImages.remove(faceImages.keySet().iterator().next());ui.post(()->completeFace.accept(stamp));}
                }
                if(rawChannels&&image!=null&&live(g)&&SystemClock.elapsedRealtimeNanos()-began>=800000000L){
                    optical=rawOpticalSample(image,c);
                    if(optical!=null){long stamp=image.getTimestamp();JSONObject item=new JSONObject();put(item,"measurements",optical);faceImages.put(stamp,item);while(faceImages.size()>3)faceImages.remove(faceImages.keySet().iterator().next());ui.post(()->completeFace.accept(stamp));}
                }
            }catch(RuntimeException ignored){}
        },ui);
        cleanup=()->{faceImages.clear();faceResults.clear();faceVisuals.clear();if(sm!=null)sm.unregisterListener(syncListener);if(session[0]!=null)session[0].close();if(device[0]!=null)device[0].close();reader.close();};
        if(metric.equals("sync")&&sm!=null)for(android.hardware.Sensor sensor:sm.getSensorList(android.hardware.Sensor.TYPE_ALL))
            if("com.google.sensor.camera_vsync".equals(sensor.getStringType()))sm.registerListener(syncListener,sensor,50000,ui);

        cm.openCamera(id,new CameraDevice.StateCallback(){
            @Override public void onOpened(CameraDevice d){if(!live(g)){d.close();return;}device[0]=d;try{
                d.createCaptureSession(Collections.singletonList(reader.getSurface()),new CameraCaptureSession.StateCallback(){
                    @Override public void onConfigureFailed(CameraCaptureSession s){s.close();cameraFailure(g,"Unavailable");}
                    @Override public void onConfigured(CameraCaptureSession s){if(!live(g)){s.close();return;}session[0]=s;try{
                        CaptureRequest.Builder b=d.createCaptureRequest(CameraDevice.TEMPLATE_PREVIEW);b.addTarget(reader.getSurface());
                        if(faceMode){
                            int[] modes=c.get(CameraCharacteristics.STATISTICS_INFO_AVAILABLE_FACE_DETECT_MODES);
                            b.set(CaptureRequest.STATISTICS_FACE_DETECT_MODE,modes!=null&&contains(modes,CameraMetadata.STATISTICS_FACE_DETECT_MODE_FULL)?CameraMetadata.STATISTICS_FACE_DETECT_MODE_FULL:CameraMetadata.STATISTICS_FACE_DETECT_MODE_SIMPLE);
                            // Keep the output in sensor orientation; the thumbnail and overlay
                            // use the same explicit rotation. Avoid automatic rotate-and-crop.
                            if(Build.VERSION.SDK_INT>=31){
                                int[] available=c.get(CameraCharacteristics.SCALER_AVAILABLE_ROTATE_AND_CROP_MODES);
                                if(available!=null&&contains(available,CameraMetadata.SCALER_ROTATE_AND_CROP_NONE))
                                    b.set(CaptureRequest.SCALER_ROTATE_AND_CROP,CameraMetadata.SCALER_ROTATE_AND_CROP_NONE);
                            }
                            int[] stabilization=c.get(CameraCharacteristics.CONTROL_AVAILABLE_VIDEO_STABILIZATION_MODES);
                            if(stabilization!=null&&contains(stabilization,CameraMetadata.CONTROL_VIDEO_STABILIZATION_MODE_OFF))
                                b.set(CaptureRequest.CONTROL_VIDEO_STABILIZATION_MODE,CameraMetadata.CONTROL_VIDEO_STABILIZATION_MODE_OFF);

                        }
                        if(metric.equals("ois_samples")){
                            b.set(CaptureRequest.STATISTICS_OIS_DATA_MODE,CameraMetadata.STATISTICS_OIS_DATA_MODE_ON);
                            b.set(CaptureRequest.LENS_OPTICAL_STABILIZATION_MODE,CameraMetadata.LENS_OPTICAL_STABILIZATION_MODE_ON);
                        }

                        s.setRepeatingRequest(b.build(),new CameraCaptureSession.CaptureCallback(){
                            @Override public void onCaptureCompleted(CameraCaptureSession se,CaptureRequest req,TotalCaptureResult v){
                                if(!live(g))return;
                                JSONObject f=new JSONObject();Long stamp=v.get(CaptureResult.SENSOR_TIMESTAMP),exp=v.get(CaptureResult.SENSOR_EXPOSURE_TIME),frame=v.get(CaptureResult.SENSOR_FRAME_DURATION),skew=v.get(CaptureResult.SENSOR_ROLLING_SHUTTER_SKEW);
                                Float focus=v.get(CaptureResult.LENS_FOCUS_DISTANCE);Integer ois=v.get(CaptureResult.LENS_OPTICAL_STABILIZATION_MODE);
                                if(exp!=null)put(f,"Exposure (ms)",exp/1e6);if(frame!=null)put(f,"Frame duration (ms)",frame/1e6);if(skew!=null)put(f,"Rolling shutter (ms)",skew/1e6);
                                put(f,"ISO",v.get(CaptureResult.SENSOR_SENSITIVITY));put(f,"Focus (m⁻¹)",focus);put(f,"OIS mode",ois);put(f,"Physical camera",v.get(CaptureResult.LOGICAL_MULTI_CAMERA_ACTIVE_PHYSICAL_ID));
                                put(f,"Aperture (f-number)",v.get(CaptureResult.LENS_APERTURE));put(f,"Focal length (mm)",v.get(CaptureResult.LENS_FOCAL_LENGTH));
                                put(f,"AF state",v.get(CaptureResult.CONTROL_AF_STATE));put(f,"AE state",v.get(CaptureResult.CONTROL_AE_STATE));put(f,"AWB state",v.get(CaptureResult.CONTROL_AWB_STATE));
                                android.graphics.Rect crop=v.get(CaptureResult.SCALER_CROP_REGION);if(crop!=null){put(f,"Crop left (px)",crop.left);put(f,"Crop top (px)",crop.top);put(f,"Crop width (px)",crop.width());put(f,"Crop height (px)",crop.height());}
                                if(stamp!=null)latestCameraFrame=Math.max(latestCameraFrame,stamp);
                                put(f,"Sensor timestamp (ns)",stamp);if(stamp!=null)put(f,"Sensor timestamp exact (ns)",Long.toString(stamp));Double dt=stamp!=null&&last[0]>=0&&stamp>last[0]?(stamp-last[0])/1e6:null;if(stamp!=null)last[0]=stamp;if(dt!=null){put(f,"Frame interval (ms)",dt);put(f,"Frame rate (Hz)",1000.0/dt);}
                                Integer timeSource=c.get(CameraCharacteristics.SENSOR_INFO_TIMESTAMP_SOURCE);
                                if(stamp!=null&&timeSource!=null&&timeSource==CameraMetadata.SENSOR_INFO_TIMESTAMP_SOURCE_REALTIME)put(f,"Capture-to-callback (ms)",(SystemClock.elapsedRealtimeNanos()-stamp)/1e6);
                                Double head=null;if(metric.equals("focus")){if(focus!=null)head=(double)focus;}else if(metric.equals("time"))head=dt;else if(metric.equals("ois")){if(ois!=null)head=(double)ois;}else if(exp!=null)head=exp/1e6;
                                if((rawChannels||previewMode)&&stamp!=null){
                                    if(SystemClock.elapsedRealtimeNanos()-began<800000000L)return;
                                    JSONObject graph=new JSONObject();put(graph,"kind","camera_image");
                                    faceResults.put(stamp,f);faceVisuals.put(stamp,graph);
                                    while(faceResults.size()>12){Long old=faceResults.keySet().iterator().next();faceResults.remove(old);faceVisuals.remove(old);}
                                    completeFace.accept(stamp);return;
                                }
                                if(special){
                                    if(rawChannels||SystemClock.elapsedRealtimeNanos()-began<800000000L)return;
                                    head=null;
                                    switch(metric){
                                        case "face":{
                                            android.hardware.camera2.params.Face[] faces=v.get(CaptureResult.STATISTICS_FACES);
                                            if(faces==null||stamp==null)return;
                                            put(f,"Detected faces",faces.length);put(f,"Face detection mode",v.get(CaptureResult.STATISTICS_FACE_DETECT_MODE));
                                            android.graphics.Rect array=v.get(CaptureResult.SCALER_CROP_REGION);
                                            if(array==null){
                                                Integer distortion=v.get(CaptureResult.DISTORTION_CORRECTION_MODE);
                                                android.graphics.Rect a=distortion!=null&&distortion==CameraMetadata.DISTORTION_CORRECTION_MODE_OFF?c.get(CameraCharacteristics.SENSOR_INFO_PRE_CORRECTION_ACTIVE_ARRAY_SIZE):c.get(CameraCharacteristics.SENSOR_INFO_ACTIVE_ARRAY_SIZE);
                                                if(a!=null)array=new android.graphics.Rect(0,0,a.width(),a.height());
                                            }
                                            JSONObject visualData=new JSONObject();put(visualData,"kind","face");
                                            Integer rotateCrop=Build.VERSION.SDK_INT>=31?v.get(CaptureResult.SCALER_ROTATE_AND_CROP):null;
                                            put(visualData,"rotateCrop",rotateCrop);
                                            Integer stab=v.get(CaptureResult.CONTROL_VIDEO_STABILIZATION_MODE);
                                            put(visualData,"videoStabilization",stab);
                                            put(f,"Rotate-and-crop mode",rotateCrop);
                                            if(array!=null){put(visualData,"frame",new JSONArray(Arrays.asList(array.left,array.top,array.right,array.bottom)));put(f,"Sensor crop left (px)",array.left);put(f,"Sensor crop top (px)",array.top);put(f,"Sensor crop width (px)",array.width());put(f,"Sensor crop height (px)",array.height());}
                                            JSONArray boxes=new JSONArray();int i=0;
                                            for(android.hardware.camera2.params.Face face:faces){
                                                if(i>=16)break;i++;android.graphics.Rect r=face.getBounds();
                                                JSONObject box=new JSONObject();put(box,"rect",new JSONArray(Arrays.asList(r.left,r.top,r.right,r.bottom)));put(box,"score",face.getScore());
                                                put(f,"Face "+i+" left (sensor px)",r.left);put(f,"Face "+i+" top (sensor px)",r.top);put(f,"Face "+i+" width (sensor px)",r.width());put(f,"Face "+i+" height (sensor px)",r.height());put(f,"Face "+i+" score",face.getScore());
                                                android.graphics.Point[] pts={face.getLeftEyePosition(),face.getRightEyePosition(),face.getMouthPosition()};
                                                String[] labels={"Left eye","Right eye","Mouth"};
                                                for(int j=0;j<pts.length;j++)if(pts[j]!=null){put(box,labels[j],new JSONArray(Arrays.asList(pts[j].x,pts[j].y)));put(f,"Face "+i+" "+labels[j]+" (sensor px)",pts[j].x+", "+pts[j].y);}
                                                if(pts[0]!=null&&pts[1]!=null){
                                                    double separation=Math.hypot(pts[0].x-pts[1].x,pts[0].y-pts[1].y);
                                                    put(box,"eyeSeparation",separation);put(f,"Face "+i+" eye separation (sensor px)",separation);
                                                }
                                                put(f,"Face "+i+" landmarks reported",(pts[0]!=null?1:0)+(pts[1]!=null?1:0)+(pts[2]!=null?1:0));
                                                boxes.put(box);
                                            }
                                            put(visualData,"faces",boxes);faceResults.put(stamp,f);faceVisuals.put(stamp,visualData);
                                            while(faceResults.size()>12){Long old=faceResults.keySet().iterator().next();faceResults.remove(old);faceVisuals.remove(old);}
                                            completeFace.accept(stamp);return;
                                        }
                                        case "flicker":{
                                            Integer q=v.get(CaptureResult.STATISTICS_SCENE_FLICKER);
                                            if(q!=null){put(f,"Scene flicker code",q);if(q==CameraMetadata.STATISTICS_SCENE_FLICKER_50HZ)head=50.0;else if(q==CameraMetadata.STATISTICS_SCENE_FLICKER_60HZ)head=60.0;else if(q==CameraMetadata.STATISTICS_SCENE_FLICKER_NONE){head=0.0;put(f,"Interpretation","No classified flicker");}}
                                            break;
                                        }
                                        case "ois_samples":{
                                            android.hardware.camera2.params.OisSample[] o=v.get(CaptureResult.STATISTICS_OIS_SAMPLES);
                                            if(o!=null&&o.length>0){
                                                double sq=0;for(android.hardware.camera2.params.OisSample sample:o)sq+=sample.getXshift()*sample.getXshift()+sample.getYshift()*sample.getYshift();
                                                head=Math.sqrt(sq/o.length);put(f,"OIS samples",o.length);put(f,"Last X shift (px)",o[o.length-1].getXshift());put(f,"Last Y shift (px)",o[o.length-1].getYshift());
                                            }break;
                                        }
                                        case "sync":{
                                            if(dt!=null){head=dt;put(f,"Frame interval (ms)",dt);}
                                            for(Map.Entry<String,Integer> e:syncCounts.entrySet())put(f,e.getKey()+" events",e.getValue());
                                            if(counter[0]>=0)put(f,"V-Sync 2 raw integer bits",counter[0]);
                                            Integer source=c.get(CameraCharacteristics.SENSOR_INFO_TIMESTAMP_SOURCE);
                                            if(stamp!=null&&source!=null&&source==CameraMetadata.SENSOR_INFO_TIMESTAMP_SOURCE_REALTIME&&!syncTimes.isEmpty()){
                                                long nearest=Long.MAX_VALUE;for(long t:syncTimes)nearest=Math.min(nearest,Math.abs(t-stamp));put(f,"Nearest received V-Sync separation (ms)",nearest/1e6);
                                            }
                                            break;
                                        }
                                        case "awb":{
                                            android.hardware.camera2.params.RggbChannelVector gains=v.get(CaptureResult.COLOR_CORRECTION_GAINS);
                                            if(gains!=null){head=(double)gains.getRed();put(f,"Red gain",gains.getRed());put(f,"Green-even gain",gains.getGreenEven());put(f,"Green-odd gain",gains.getGreenOdd());put(f,"Blue gain",gains.getBlue());}
                                            break;
                                        }
                                    }
                                    if(head==null){fields=f;value=null;visual=null;state=cameraOnce?"Measuring":"Waiting";return;}
                                    cameraReading(g,head,f,SystemClock.elapsedRealtimeNanos());return;
                                }
                                cameraReading(g,head,f,SystemClock.elapsedRealtimeNanos());
                            }
                        },ui);
                    }catch(Exception e){cameraFailure(g,"Unavailable");}}
                },ui);
            }catch(Exception e){cameraFailure(g,"Unavailable");}}
            @Override public void onDisconnected(CameraDevice d){d.close();cameraFailure(g,"Unavailable");}
            @Override public void onError(CameraDevice d,int code){d.close();cameraFailure(g,"Unavailable");}
        },ui);
    }
    /** Ephemeral, downsampled grayscale camera preview. Geometry remains in sensor coordinates. */
    private static JSONObject faceThumbnail(Image image,CameraCharacteristics c){
        if(image.getFormat()!=android.graphics.ImageFormat.YUV_420_888)return null;
        Image.Plane y=image.getPlanes()[0];android.graphics.Rect crop=image.getCropRect();
        int w=crop.width(),h=crop.height();if(w<=0||h<=0)return null;
        double scale=Math.min(1.0,320.0/Math.max(w,h));int outW=Math.max(1,(int)(w*scale)),outH=Math.max(1,(int)(h*scale));
        int[] pixels=new int[outW*outH];long sum=0,square=0;int min=255,max=0;java.nio.ByteBuffer buf=y.getBuffer().duplicate();int offset=buf.position();
        for(int j=0;j<outH;j++)for(int i=0;i<outW;i++){
            int pos=offset+(crop.top+j*h/outH)*y.getRowStride()+(crop.left+i*w/outW)*y.getPixelStride();
            if(pos<offset||pos>=buf.limit())return null;
            int code=buf.get(pos)&255;sum+=code;square+=(long)code*code;min=Math.min(min,code);max=Math.max(max,code);pixels[j*outW+i]=0xff000000|(code<<16)|(code<<8)|code;
        }
        android.graphics.Bitmap bitmap=android.graphics.Bitmap.createBitmap(pixels,outW,outH,android.graphics.Bitmap.Config.ARGB_8888);
        Integer orientation=c.get(CameraCharacteristics.SENSOR_ORIENTATION);
        android.graphics.Matrix m=new android.graphics.Matrix();m.postRotate(orientation==null?0:orientation);
        android.graphics.Bitmap oriented=android.graphics.Bitmap.createBitmap(bitmap,0,0,outW,outH,m,true);
        java.io.ByteArrayOutputStream bytes=new java.io.ByteArrayOutputStream();
        try{
            if(!oriented.compress(android.graphics.Bitmap.CompressFormat.JPEG,75,bytes))return null;
            JSONObject result=new JSONObject(),geometry=new JSONObject();
            put(geometry,"bufferWidth",image.getWidth());put(geometry,"bufferHeight",image.getHeight());
            put(geometry,"crop",new JSONArray(Arrays.asList(crop.left,crop.top,crop.right,crop.bottom)));
            put(geometry,"rotation",orientation==null?0:orientation);
            put(geometry,"width",oriented.getWidth());put(geometry,"height",oriented.getHeight());
            put(result,"geometry",geometry);
            JSONObject stats=new JSONObject();double mean=(double)sum/pixels.length;
            put(stats,"Mean Y code (DN)",mean);put(stats,"Y code standard deviation (DN)",Math.sqrt(Math.max(0,(double)square/pixels.length-mean*mean)));
            put(stats,"Minimum Y code (DN)",min);put(stats,"Maximum Y code (DN)",max);put(stats,"Sampled pixels",pixels.length);
            put(result,"measurements",stats);
            put(result,"image","data:image/jpeg;base64,"+android.util.Base64.encodeToString(bytes.toByteArray(),android.util.Base64.NO_WRAP));
            return result;
        }
        finally{if(oriented!=bitmap)oriented.recycle();bitmap.recycle();Arrays.fill(pixels,0);}
    }
    /** Central 32x32 Bayer parity means. Read only sample codes, never retain a frame. */
    private static JSONObject rawOpticalSample(Image image,CameraCharacteristics c){
        if(image.getFormat()!=android.graphics.ImageFormat.RAW_SENSOR||image.getPlanes().length!=1)return null;
        Image.Plane plane=image.getPlanes()[0];int stride=plane.getRowStride(),pixel=plane.getPixelStride();
        if(pixel!=2||stride<=0)return null;
        android.graphics.Rect crop=image.getCropRect();
        int left=Math.max(crop.left,((crop.left+crop.right)/2-16)&~1),top=Math.max(crop.top,((crop.top+crop.bottom)/2-16)&~1);
        int right=Math.min(crop.right,left+32),bottom=Math.min(crop.bottom,top+32);
        java.nio.ByteBuffer b=plane.getBuffer().duplicate().order(java.nio.ByteOrder.LITTLE_ENDIAN);
        int offset=b.position();long[] sum=new long[4];int[] count=new int[4];
        for(int y=top;y<bottom;y++)for(int x=left;x<right;x++){
            long pos=(long)offset+(long)y*stride+(long)x*pixel;
            if(pos<offset||pos+1>=b.limit())continue;
            int parity=(y&1)*2+(x&1);sum[parity]+=b.getShort((int)pos)&0xffff;count[parity]++;
        }
        int total=0;long all=0;JSONObject out=new JSONObject();
        String[] parityNames={"Even row/even column","Even row/odd column","Odd row/even column","Odd row/odd column"};
        Integer cfa=c.get(CameraCharacteristics.SENSOR_INFO_COLOR_FILTER_ARRANGEMENT);
        android.util.Size array=c.get(CameraCharacteristics.SENSOR_INFO_PIXEL_ARRAY_SIZE);
        // Apply channel names only when the image represents the full pixel array.
        String[] channels=null;
        if(cfa!=null&&array!=null&&array.getWidth()==image.getWidth()&&array.getHeight()==image.getHeight()){
            switch(cfa){
                case CameraMetadata.SENSOR_INFO_COLOR_FILTER_ARRANGEMENT_RGGB:channels=new String[]{"Red","Green (R row)","Green (B row)","Blue"};break;
                case CameraMetadata.SENSOR_INFO_COLOR_FILTER_ARRANGEMENT_GRBG:channels=new String[]{"Green (R row)","Red","Blue","Green (B row)"};break;
                case CameraMetadata.SENSOR_INFO_COLOR_FILTER_ARRANGEMENT_GBRG:channels=new String[]{"Green (B row)","Blue","Red","Green (R row)"};break;
                case CameraMetadata.SENSOR_INFO_COLOR_FILTER_ARRANGEMENT_BGGR:channels=new String[]{"Blue","Green (B row)","Green (R row)","Red"};break;
            }
        }
        for(int i=0;i<4;i++){total+=count[i];all+=sum[i];if(count[i]>0)put(out,(channels==null?parityNames[i]:channels[i])+" mean (DN)",(double)sum[i]/count[i]);}
        if(total==0)return null;
        put(out,"Mean raw code (DN)",(double)all/total);put(out,"Sampled pixels",total);put(out,"CFA code",cfa);put(out,"White level (DN)",c.get(CameraCharacteristics.SENSOR_INFO_WHITE_LEVEL));
        put(out,"Interpretation","Uncorrected digital codes; no radiometric calibration");
        return out;
    }
    private void ble(int g){
        if(Build.VERSION.SDK_INT>=31&&(context.checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN)!=PackageManager.PERMISSION_GRANTED||context.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)!=PackageManager.PERMISSION_GRANTED)){unavailable(g,"Permission required");return;}
        BluetoothManager bm=context.getSystemService(BluetoothManager.class);BluetoothAdapter ba=bm==null?null:bm.getAdapter();
        if(ba==null||!ba.isEnabled()){unavailable(g,"Bluetooth unavailable");return;}
        BluetoothLeScanner scanner=ba.getBluetoothLeScanner();if(scanner==null){unavailable(g,"Unavailable");return;}
        ScanCallback cb=new ScanCallback(){
            @Override public void onScanResult(int type,ScanResult s){if(!live(g))return;JSONObject f=new JSONObject();put(f,"Primary PHY",s.getPrimaryPhy());put(f,"Secondary PHY",s.getSecondaryPhy());if(s.getTxPower()!=ScanResult.TX_POWER_NOT_PRESENT)put(f,"Advertised TX power (dBm)",s.getTxPower());reading(g,(double)s.getRssi(),f,s.getTimestampNanos());}
            @Override public void onScanFailed(int code){unavailable(g,"Unavailable");}
        };
        scanner.startScan(Collections.emptyList(),new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_LOW_LATENCY).build(),cb);cleanup=()->{try{scanner.stopScan(cb);}catch(SecurityException ignored){}};
    }
    private void cellular(int g){
        if(context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){unavailable(g,"Permission required");return;}
        TelephonyManager tm=context.getSystemService(TelephonyManager.class);
        Runnable poll=new Runnable(){@Override public void run(){if(!live(g))return;try{
            tm.requestCellInfoUpdate(context.getMainExecutor(),new TelephonyManager.CellInfoCallback(){
                @Override public void onCellInfo(List<CellInfo> cells){if(!live(g))return;
                    JSONObject f=new JSONObject();put(f,"Observed cells",cells.size());Double head=null;long stamp=SystemClock.elapsedRealtimeNanos();
                    for(CellInfo cell:cells)if(cell.isRegistered()){
                        stamp=cell.getTimeStamp();put(f,"Radio technology",cell.getClass().getSimpleName());put(f,"Observation age (ms)",Math.max(0,(SystemClock.elapsedRealtimeNanos()-stamp)/1000000));
                        if(cell instanceof CellInfoLte){CellSignalStrengthLte l=((CellInfoLte)cell).getCellSignalStrength();if(l.getRsrp()!=Integer.MAX_VALUE)head=(double)l.getRsrp();
                            android.telephony.CellIdentityLte ident=((CellInfoLte)cell).getCellIdentity();
                            put(f,"LTE EARFCN",ident.getEarfcn()==Integer.MAX_VALUE?null:ident.getEarfcn());
                            put(f,"LTE bandwidth (kHz)",ident.getBandwidth()==Integer.MAX_VALUE?null:ident.getBandwidth());
                            put(f,"LTE timing advance",l.getTimingAdvance()==Integer.MAX_VALUE?null:l.getTimingAdvance());put(f,"RSRQ (dB)",l.getRsrq()==Integer.MAX_VALUE?null:l.getRsrq());put(f,"RSSNR (dB)",l.getRssnr()==Integer.MAX_VALUE?null:l.getRssnr());put(f,"RSSI (dBm)",l.getRssi()==Integer.MAX_VALUE?null:l.getRssi());}
                        else if(cell instanceof CellInfoNr){CellSignalStrengthNr n=(CellSignalStrengthNr)((CellInfoNr)cell).getCellSignalStrength();if(n.getSsRsrp()!=Integer.MAX_VALUE)head=(double)n.getSsRsrp();
                            android.telephony.CellIdentityNr ident=(CellIdentityNr)((CellInfoNr)cell).getCellIdentity();
                            put(f,"NR-ARFCN",ident.getNrarfcn()==Integer.MAX_VALUE?null:ident.getNrarfcn());
                            if(Build.VERSION.SDK_INT>=34){int ta=n.getTimingAdvanceMicros();put(f,"NR timing advance (µs)",ta==Integer.MAX_VALUE?null:ta);}put(f,"SS-RSRQ (dB)",n.getSsRsrq()==Integer.MAX_VALUE?null:n.getSsRsrq());put(f,"SS-SINR (dB)",n.getSsSinr()==Integer.MAX_VALUE?null:n.getSsSinr());}
                        break;
                    }
                    reading(g,head,f,stamp);
                }
                @Override public void onError(int code,Throwable detail){unavailable(g,"Unavailable");}
            });
        }catch(SecurityException e){unavailable(g,"Permission required");}catch(RuntimeException e){unavailable(g,"Unavailable");}ui.postDelayed(this,5000);}};cleanup=()->ui.removeCallbacks(poll);poll.run();
    }
    @SuppressWarnings("deprecation") // ScanResult age is retained; no network identities exported.
    private void wifi(int g,Spec s){
        if(context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){unavailable(g,"Permission required");return;}
        android.net.wifi.WifiManager wm=context.getSystemService(android.net.wifi.WifiManager.class);
        if(wm==null||!wm.isWifiEnabled()){unavailable(g,"Wi-Fi unavailable");return;}
        boolean ranging=s.option.equals("rtt");
        android.net.wifi.rtt.WifiRttManager rt=context.getSystemService(android.net.wifi.rtt.WifiRttManager.class);
        if(ranging&&(rt==null||!rt.isAvailable())){unavailable(g,"Wi-Fi RTT unavailable");return;}
        final boolean[] requested={false};
        Runnable collect=()->{if(!live(g))return;
            try{
                List<android.net.wifi.ScanResult> results=wm.getScanResults();
                long now=SystemClock.elapsedRealtimeNanos();int fresh=0,responders=0;long newest=-1;android.net.wifi.ScanResult latest=null;TreeSet<Integer> frequencies=new TreeSet<>();
                android.net.wifi.rtt.RangingRequest.Builder request=new android.net.wifi.rtt.RangingRequest.Builder();int peers=0;
                for(android.net.wifi.ScanResult q:results){
                    long stamp=q.timestamp*1000L;
                    if(stamp>now||now-stamp>30000000000L)continue;
                    fresh++;if(stamp>newest){newest=stamp;latest=q;}frequencies.add(q.frequency);
                    if(q.is80211mcResponder()){responders++;if(ranging&&peers<Math.min(4,android.net.wifi.rtt.RangingRequest.getMaxPeers())){request.addAccessPoint(q);peers++;}}
                }
                JSONObject f=new JSONObject();put(f,"Recent access-point records",fresh);put(f,"RTT responders",responders);put(f,"Frequencies (MHz)",frequencies.toString());put(f,"Maximum accepted age (s)",30);
                if(!ranging){
                    if(latest!=null){put(f,"Latest scan frequency (MHz)",latest.frequency);put(f,"Latest scan RSSI (dBm)",latest.level);put(f,"Latest scan age (s)",(now-newest)/1e9);}
                    reading(g,(double)fresh,f,newest>=0?newest:now);return;
                }
                if(peers==0){fields=f;state="No compatible RTT responder";return;}
                if(requested[0])return;requested[0]=true;
                if(Build.VERSION.SDK_INT>=33&&context.checkSelfPermission(Manifest.permission.NEARBY_WIFI_DEVICES)!=PackageManager.PERMISSION_GRANTED){unavailable(g,"Permission required");return;}
                rt.startRanging(request.build(),context.getMainExecutor(),new android.net.wifi.rtt.RangingResultCallback(){
                    @Override public void onRangingFailure(int code){unavailable(g,"Ranging unavailable");}
                    @Override public void onRangingResults(List<android.net.wifi.rtt.RangingResult> rr){
                        if(!live(g))return;Double nearest=null;int successes=0;JSONObject detail=new JSONObject();
                        for(android.net.wifi.rtt.RangingResult r:rr)if(r.getStatus()==android.net.wifi.rtt.RangingResult.STATUS_SUCCESS){
                            successes++;double distance=r.getDistanceMm()/1000.0;
                            if(nearest==null||distance<nearest){nearest=distance;put(detail,"Distance standard deviation (m)",r.getDistanceStdDevMm()/1000.0);put(detail,"RSSI (dBm)",r.getRssi());put(detail,"Successful measurements",r.getNumSuccessfulMeasurements());}
                        }
                        put(detail,"Successful responders",successes);reading(g,nearest,detail,SystemClock.elapsedRealtimeNanos());
                    }
                });
            }catch(SecurityException ex){unavailable(g,"Permission required");}catch(RuntimeException ex){unavailable(g,"Unavailable");}
        };
        android.content.BroadcastReceiver receiver=new android.content.BroadcastReceiver(){@Override public void onReceive(Context c,android.content.Intent i){collect.run();}};
        android.content.IntentFilter filter=new android.content.IntentFilter(android.net.wifi.WifiManager.SCAN_RESULTS_AVAILABLE_ACTION);
        if(Build.VERSION.SDK_INT>=33)context.registerReceiver(receiver,filter,Context.RECEIVER_NOT_EXPORTED);else context.registerReceiver(receiver,filter);
        cleanup=()->context.unregisterReceiver(receiver);
        collect.run();try{wm.startScan();}catch(SecurityException ex){unavailable(g,"Permission required");}
    }
    private void classic(int g){
        if(Build.VERSION.SDK_INT>=31&&(context.checkSelfPermission(Manifest.permission.BLUETOOTH_SCAN)!=PackageManager.PERMISSION_GRANTED||context.checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)!=PackageManager.PERMISSION_GRANTED)){unavailable(g,"Permission required");return;}
        BluetoothManager bm=context.getSystemService(BluetoothManager.class);BluetoothAdapter ba=bm==null?null:bm.getAdapter();
        if(ba==null||!ba.isEnabled()){unavailable(g,"Bluetooth unavailable");return;}
        android.content.BroadcastReceiver receiver=new android.content.BroadcastReceiver(){@Override public void onReceive(Context c,android.content.Intent i){
            if(!live(g))return;
            if(BluetoothDevice.ACTION_FOUND.equals(i.getAction())){
                short rssi=i.getShortExtra(BluetoothDevice.EXTRA_RSSI,Short.MIN_VALUE);if(rssi==Short.MIN_VALUE)return;
                JSONObject f=new JSONObject();put(f,"Discovery events",samples+1);reading(g,(double)rssi,f,SystemClock.elapsedRealtimeNanos());
            }else if(BluetoothAdapter.ACTION_DISCOVERY_FINISHED.equals(i.getAction())&&samples==0)unavailable(g,"No discoverable device");
        }};
        android.content.IntentFilter filter=new android.content.IntentFilter(BluetoothDevice.ACTION_FOUND);filter.addAction(BluetoothAdapter.ACTION_DISCOVERY_FINISHED);
        if(Build.VERSION.SDK_INT>=33)context.registerReceiver(receiver,filter,Context.RECEIVER_EXPORTED);else context.registerReceiver(receiver,filter);
        cleanup=()->{try{ba.cancelDiscovery();}catch(SecurityException ignored){}try{context.unregisterReceiver(receiver);}catch(RuntimeException ignored){}};
        if(!ba.startDiscovery())unavailable(g,"Discovery unavailable");
    }
    private void aware(int g){
        android.net.wifi.aware.WifiAwareManager wm=context.getSystemService(android.net.wifi.aware.WifiAwareManager.class);
        if(wm==null||!wm.isAvailable()){unavailable(g,"Wi-Fi Aware unavailable");return;}
        if(Build.VERSION.SDK_INT>=33&&context.checkSelfPermission(Manifest.permission.NEARBY_WIFI_DEVICES)!=PackageManager.PERMISSION_GRANTED){unavailable(g,"Permission required");return;}
        if(Build.VERSION.SDK_INT<33&&context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){unavailable(g,"Permission required");return;}
        final android.net.wifi.aware.WifiAwareSession[] session={null};
        final android.net.wifi.aware.SubscribeDiscoverySession[] discovery={null};
        cleanup=()->{if(discovery[0]!=null)discovery[0].close();if(session[0]!=null)session[0].close();};
        try{wm.attach(new android.net.wifi.aware.AttachCallback(){
            @Override public void onAttachFailed(){unavailable(g,"Unavailable");}
            @Override public void onAttached(android.net.wifi.aware.WifiAwareSession a){
                if(!live(g)){a.close();return;}session[0]=a;
                try{a.subscribe(new android.net.wifi.aware.SubscribeConfig.Builder().setServiceName("mnml-lab").build(),new android.net.wifi.aware.DiscoverySessionCallback(){
                    @Override public void onSubscribeStarted(android.net.wifi.aware.SubscribeDiscoverySession d){if(!live(g)){d.close();return;}discovery[0]=d;state="Waiting for mnml-lab peer";}
                    @Override public void onSessionConfigFailed(){unavailable(g,"Unavailable");}
                    @Override public void onServiceDiscovered(android.net.wifi.aware.PeerHandle peer,byte[] ignored,List<byte[]> filters){if(!live(g))return;JSONObject f=new JSONObject();put(f,"Service","mnml-lab");reading(g,(double)(samples+1),f,SystemClock.elapsedRealtimeNanos());}
                },ui);}catch(SecurityException ex){unavailable(g,"Permission required");}
            }
        },ui);}catch(SecurityException ex){unavailable(g,"Permission required");}
    }
    private void direct(int g){
        if(Build.VERSION.SDK_INT>=33&&context.checkSelfPermission(Manifest.permission.NEARBY_WIFI_DEVICES)!=PackageManager.PERMISSION_GRANTED){unavailable(g,"Permission required");return;}
        if(Build.VERSION.SDK_INT<33&&context.checkSelfPermission(Manifest.permission.ACCESS_FINE_LOCATION)!=PackageManager.PERMISSION_GRANTED){unavailable(g,"Permission required");return;}
        android.net.wifi.p2p.WifiP2pManager wm=context.getSystemService(android.net.wifi.p2p.WifiP2pManager.class);
        if(wm==null){unavailable(g,"Unavailable");return;}
        android.net.wifi.p2p.WifiP2pManager.Channel channel=wm.initialize(context,Looper.getMainLooper(),()->unavailable(g,"Unavailable"));
        if(channel==null){unavailable(g,"Unavailable");return;}
        Runnable peers=new Runnable(){@Override public void run(){if(!live(g))return;
            try{wm.requestPeers(channel,list->{if(!live(g))return;JSONObject f=new JSONObject();put(f,"Discovered peer records",list.getDeviceList().size());reading(g,(double)list.getDeviceList().size(),f,SystemClock.elapsedRealtimeNanos());});}
            catch(SecurityException ex){unavailable(g,"Permission required");}ui.postDelayed(this,3000);
        }};
        cleanup=()->{ui.removeCallbacks(peers);try{wm.stopPeerDiscovery(channel,null);}catch(RuntimeException ignored){}channel.close();};
        try{wm.discoverPeers(channel,new android.net.wifi.p2p.WifiP2pManager.ActionListener(){public void onSuccess(){if(live(g))peers.run();}public void onFailure(int reason){unavailable(g,"Discovery unavailable");}});}
        catch(SecurityException ex){unavailable(g,"Permission required");}
    }
    private void nfc(int g){
        NfcAdapter a=NfcAdapter.getDefaultAdapter(context);if(a==null||!a.isEnabled()){unavailable(g,"NFC unavailable");return;}
        a.enableReaderMode(activity,tag->ui.post(()->{if(!live(g))return;JSONObject f=new JSONObject();put(f,"Technologies",String.join(", ",tag.getTechList()));reading(g,(double)(samples+1),f,SystemClock.elapsedRealtimeNanos());}),NfcAdapter.FLAG_READER_NFC_A|NfcAdapter.FLAG_READER_NFC_B|NfcAdapter.FLAG_READER_NFC_F|NfcAdapter.FLAG_READER_NFC_V|NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK,null);cleanup=()->a.disableReaderMode(activity);
    }
    void testOutput(int id){if(active!=null&&active.id==id&&!permissionNeeded(id))try{outputAction.run();}catch(RuntimeException ex){unavailable(generation,"Unavailable");}}
    void destroy(){stop();audioExecutor.shutdownNow();}
    private void usb(int g,Spec s){
        android.hardware.usb.UsbManager m=context.getSystemService(android.hardware.usb.UsbManager.class);
        Runnable poll=new Runnable(){@Override public void run(){if(!live(g))return;try{
            JSONObject f=new JSONObject();int count;
            if(s.option.equals("host")){
                Map<String,android.hardware.usb.UsbDevice> devices=m.getDeviceList();count=devices.size();
                StringJoiner classes=new StringJoiner(", ");for(android.hardware.usb.UsbDevice d:devices.values())classes.add(String.valueOf(d.getDeviceClass()));put(f,"USB device classes",classes.toString());if(count==1)put(f,"Single USB device class",devices.values().iterator().next().getDeviceClass());
            }else{android.hardware.usb.UsbAccessory[] a=m.getAccessoryList();count=a==null?0:a.length;}
            put(f,"Attached records",count);reading(g,(double)count,f,SystemClock.elapsedRealtimeNanos());
        }catch(RuntimeException e){unavailable(g,"Unavailable");}ui.postDelayed(this,1000);}};
        cleanup=()->ui.removeCallbacks(poll);poll.run();
    }
    private void interactive(int g){
        PowerManager pm=context.getSystemService(PowerManager.class);
        Runnable poll=new Runnable(){@Override public void run(){if(!live(g))return;
            if(pm==null){unavailable(g,"Unavailable");return;}
            JSONObject f=new JSONObject();boolean v=pm.isInteractive();put(f,"Interactive",v);
            reading(g,v?1.0:0.0,f,SystemClock.elapsedRealtimeNanos());ui.postDelayed(this,1000);
        }};cleanup=()->ui.removeCallbacks(poll);poll.run();
    }
    private void charging(int g){
        Runnable poll=new Runnable(){@Override public void run(){if(!live(g))return;
            try{
                android.content.Intent b=context.registerReceiver(null,new android.content.IntentFilter(android.content.Intent.ACTION_BATTERY_CHANGED));
                if(b==null){unavailable(g,"Unavailable");}else{
                    JSONObject f=new JSONObject();int plug=b.getIntExtra(BatteryManager.EXTRA_PLUGGED,0),status=b.getIntExtra(BatteryManager.EXTRA_STATUS,BatteryManager.BATTERY_STATUS_UNKNOWN);
                    put(f,"Plugged code",plug);put(f,"Battery status code",status);put(f,"Power source",plug==1?"AC":plug==2?"USB":plug==4?"Wireless":plug==8?"Dock":plug==0?"Unplugged":"Other");
                    put(f,"Battery status",status==2?"Charging":status==3?"Discharging":status==4?"Not charging":status==5?"Full":"Unknown");
                    int v=b.getIntExtra(BatteryManager.EXTRA_VOLTAGE,0);if(v>0)put(f,"Battery voltage (V)",v/1000.0);
                    BatteryManager bm=context.getSystemService(BatteryManager.class);if(bm!=null){long current=bm.getLongProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW);if(current!=Long.MIN_VALUE&&current!=Integer.MIN_VALUE)put(f,"Net battery current (mA)",current/1000.0);}
                    reading(g,(double)plug,f,SystemClock.elapsedRealtimeNanos());
                }
            }catch(RuntimeException e){unavailable(g,"Unavailable");}ui.postDelayed(this,1000);
        }};cleanup=()->ui.removeCallbacks(poll);poll.run();
    }
    private void display(int g){
        Choreographer choreo=Choreographer.getInstance();
        Choreographer.FrameCallback cb=new Choreographer.FrameCallback(){
            long last=-1;
            @Override public void doFrame(long stamp){if(!live(g))return;
                if(last>=0&&stamp>last){
                    JSONObject f=new JSONObject();android.view.Display d=activity.getWindowManager().getDefaultDisplay();
                    put(f,"Display mode refresh (Hz)",d.getRefreshRate());put(f,"Frame interval (ms)",(stamp-last)/1e6);
                    put(f,"Width (px)",d.getMode().getPhysicalWidth());put(f,"Height (px)",d.getMode().getPhysicalHeight());
                    reading(g,(stamp-last)/1e6,f,stamp);
                }last=stamp;choreo.postFrameCallback(this);
            }
        };cleanup=()->choreo.removeFrameCallback(cb);choreo.postFrameCallback(cb);
    }
    private void flashlight(int g)throws Exception{
        if(context.checkSelfPermission(Manifest.permission.CAMERA)!=PackageManager.PERMISSION_GRANTED){unavailable(g,"Permission required");return;}
        CameraManager cm=context.getSystemService(CameraManager.class);String found=null;
        for(String id:cm.getCameraIdList())if(Boolean.TRUE.equals(cm.getCameraCharacteristics(id).get(CameraCharacteristics.FLASH_INFO_AVAILABLE))){found=id;break;}
        if(found==null){unavailable(g,"Unavailable");return;}final String id=found;final boolean[] known={false},on={false},own={false};
        final Double[] rear={null};final android.hardware.SensorManager sm=context.getSystemService(android.hardware.SensorManager.class);
        android.hardware.Sensor light=null;for(android.hardware.Sensor s:sm.getSensorList(android.hardware.Sensor.TYPE_ALL))if("com.google.sensor.rear_light".equals(s.getStringType())){light=s;break;}
        Runnable update=()->{if(!live(g)||!known[0])return;JSONObject f=new JSONObject();put(f,"Torch state",on[0]?"On":"Off");if(rear[0]!=null)put(f,"Rear-light scalar (uncalibrated)",rear[0]);reading(g,on[0]?1.0:0.0,f,SystemClock.elapsedRealtimeNanos());};
        CameraManager.TorchCallback cb=new CameraManager.TorchCallback(){
            @Override public void onTorchModeChanged(String camera,boolean enabled){if(!live(g)||!id.equals(camera))return;known[0]=true;on[0]=enabled;update.run();}
            @Override public void onTorchModeUnavailable(String camera){if(live(g)&&id.equals(camera)){known[0]=false;unavailable(g,"Torch unavailable");}}
        };
        android.hardware.SensorEventListener listener=new android.hardware.SensorEventListener(){
            public void onAccuracyChanged(android.hardware.Sensor s,int a){}
            public void onSensorChanged(android.hardware.SensorEvent e){if(live(g)&&e.values.length>0&&Float.isFinite(e.values[0])){rear[0]=(double)e.values[0];update.run();}}
        };
        cleanup=()->{sm.unregisterListener(listener);cm.unregisterTorchCallback(cb);if(own[0])try{cm.setTorchMode(id,false);}catch(Exception ignored){}};
        cm.registerTorchCallback(cb,ui);if(light!=null)sm.registerListener(listener,light,50000,ui);
        outputAction=()->{if(!live(g)||!known[0]||on[0]||own[0])return;try{
            cm.setTorchMode(id,true);own[0]=true;
            ui.postDelayed(()->{if(!live(g)||!own[0])return;try{cm.setTorchMode(id,false);own[0]=false;}catch(Exception ex){unavailable(g,"Torch unavailable");}},800);
        }catch(Exception e){unavailable(g,"Torch unavailable");}};
    }
    private void haptic(int g){
        android.hardware.SensorManager sm=context.getSystemService(android.hardware.SensorManager.class);
        android.hardware.Sensor linear=sm==null?null:sm.getDefaultSensor(android.hardware.Sensor.TYPE_LINEAR_ACCELERATION);
        Vibrator vibrator=context.getSystemService(Vibrator.class);
        if(linear==null||vibrator==null||!vibrator.hasVibrator()){unavailable(g,"Unavailable");return;}
        long[] end={0};double[] sum={0},peak={0};int[] count={0};
        android.hardware.SensorEventListener listener=new android.hardware.SensorEventListener(){
            public void onAccuracyChanged(android.hardware.Sensor s,int a){}
            public void onSensorChanged(android.hardware.SensorEvent e){if(!live(g)||end[0]==0||e.timestamp>end[0]||e.values.length<3)return;double n=Math.hypot(Math.hypot(e.values[0],e.values[1]),e.values[2]);if(!Double.isFinite(n))return;sum[0]+=n*n;peak[0]=Math.max(peak[0],n);count[0]++;}
        };
        cleanup=()->{sm.unregisterListener(listener);if(end[0]!=0)vibrator.cancel();end[0]=0;};
        if(!sm.registerListener(listener,linear,10000,ui)){unavailable(g,"Unavailable");return;}
        state="Run output test";
        outputAction=()->{if(!live(g)||end[0]!=0)return;sum[0]=peak[0]=0;count[0]=0;
            end[0]=SystemClock.elapsedRealtimeNanos()+500000000L;state="Measuring response";value=null;fields=null;visual=null;
            vibrator.vibrate(VibrationEffect.createOneShot(180,80));
            ui.postDelayed(()->{if(!live(g)||end[0]==0)return;end[0]=0;JSONObject f=new JSONObject();put(f,"Command duration (ms)",180);put(f,"Requested amplitude code",80);put(f,"Observation window (ms)",500);put(f,"Acceleration samples",count[0]);put(f,"Peak acceleration (m/s²)",count[0]>0?peak[0]:null);reading(g,count[0]>0?Math.sqrt(sum[0]/count[0]):null,f,SystemClock.elapsedRealtimeNanos());},550);
        };
    }
    private void thermal(int g,Spec s){
        PowerManager pm=context.getSystemService(PowerManager.class);
        Runnable poll=new Runnable(){@Override public void run(){if(!live(g))return;try{JSONObject f=new JSONObject();put(f,"Thermal status",pm.getCurrentThermalStatus());double v=s.option.equals("headroom")&&Build.VERSION.SDK_INT>=30?pm.getThermalHeadroom(0):pm.getCurrentThermalStatus();reading(g,Double.isFinite(v)?v:null,f,SystemClock.elapsedRealtimeNanos());}catch(RuntimeException e){unavailable(g,"Unavailable");}ui.postDelayed(this,s.option.equals("headroom")?10000:1000);}};cleanup=()->ui.removeCallbacks(poll);poll.run();
    }
    void touch(MotionEvent e){
        Spec s=active;if(s==null||!s.kind.equals("touch")||e.getPointerCount()==0)return;
        if(e.getActionMasked()!=MotionEvent.ACTION_DOWN&&e.getActionMasked()!=MotionEvent.ACTION_MOVE&&e.getActionMasked()!=MotionEvent.ACTION_POINTER_DOWN)return;
        int i=Math.min(e.getActionIndex(),e.getPointerCount()-1);JSONObject f=new JSONObject();
        put(f,"Window width (px)",activity.getWindow().getDecorView().getWidth());put(f,"Window height (px)",activity.getWindow().getDecorView().getHeight());
        put(f,"X (px)",e.getX(i));put(f,"Y (px)",e.getY(i));put(f,"Pressure (relative)",e.getPressure(i));put(f,"Major (px)",e.getTouchMajor(i));put(f,"Minor (px)",e.getTouchMinor(i));put(f,"Orientation (rad)",e.getOrientation(i));put(f,"Tool type",e.getToolType(i));put(f,"Pointer count",e.getPointerCount());
        double v=s.option.equals("pressure")?e.getPressure(i):s.option.equals("major")?e.getTouchMajor(i):s.option.equals("minor")?e.getTouchMinor(i):s.option.equals("orientation")?e.getOrientation(i):s.option.equals("tool")?e.getToolType(i):e.getX(i);
        reading(generation,v,f,SystemClock.elapsedRealtimeNanos());
    }
    void key(KeyEvent e){
        if(active==null||!active.kind.equals("keys")||e.getAction()!=KeyEvent.ACTION_DOWN)return;
        int k=e.getKeyCode();if(k!=KeyEvent.KEYCODE_VOLUME_UP&&k!=KeyEvent.KEYCODE_VOLUME_DOWN&&k!=KeyEvent.KEYCODE_VOLUME_MUTE)return;
        JSONObject f=new JSONObject();put(f,"Key code",k);put(f,"Repeat count",e.getRepeatCount());reading(generation,(double)k,f,SystemClock.elapsedRealtimeNanos());
    }
}
