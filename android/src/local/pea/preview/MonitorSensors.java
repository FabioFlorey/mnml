package local.pea.preview;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.hardware.TriggerEvent;
import android.hardware.TriggerEventListener;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

/** Foreground-only, latest-value diagnostics. No files, network or retained samples. */
final class MonitorSensors implements SensorEventListener {
    interface Callback { void snapshot(String json); }
    private final SensorManager manager;
    private final Context context;
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final Map<Sensor,Entry> sensors=new LinkedHashMap<>();
    private Callback callback;
    private int nextId;
    private long lastRearm;
    private boolean dynamicRegistered,inventory;
    private Sensor selected;
    private long selectedAt;
    private int samplePeriod=100000,publishPeriod=250;
    private boolean vibration,magneticAC;
    private final MagneticAC ac=new MagneticAC();
    private final java.util.ArrayDeque<double[]> vibrationSamples=new java.util.ArrayDeque<>();
    private static final class Entry {
        final int id; final Sensor sensor;
        String state="Waiting"; JSONArray values; long time=-1;
        int accuracy=-2; boolean armed; long samples; boolean primary;
        final SensorRateWindow rate=new SensorRateWindow();
        Entry(int id,Sensor sensor){this.id=id;this.sensor=sensor;}
    }
    MonitorSensors(Context context){this.context=context.getApplicationContext();manager=context.getSystemService(SensorManager.class);}
    private static void put(JSONObject obj,String key,Object value){
        try{obj.put(key,value==null?JSONObject.NULL:value);}catch(org.json.JSONException ignored){}
    }
    private void sample(Entry e,float[] values,long time,int accuracy){
        if(callback==null||e==null||(inventory&&(selected!=e.sensor||time<selectedAt)))return;
        JSONArray a=new JSONArray();
        for(float v:values){try{a.put(Float.isFinite(v)?(Object)(double)v:JSONObject.NULL);}catch(RuntimeException ignored){}}
        e.values=a;e.time=time;e.accuracy=accuracy;e.state="Reading";e.samples++;
        if(inventory&&e.sensor.getReportingMode()==Sensor.REPORTING_MODE_CONTINUOUS)e.rate.add(time);
        if(magneticAC&&e.sensor.getType()==Sensor.TYPE_MAGNETIC_FIELD)ac.add(time,values,e.sensor.getMaximumRange());
        if(vibration&&e.sensor.getType()==Sensor.TYPE_LINEAR_ACCELERATION&&values.length>=3&&Float.isFinite(values[0])&&Float.isFinite(values[1])&&Float.isFinite(values[2])){
            double power=(double)values[0]*values[0]+(double)values[1]*values[1]+(double)values[2]*values[2];
            vibrationSamples.addLast(new double[]{time,power,values[0],values[1],values[2]});
            while(!vibrationSamples.isEmpty()&&(time-vibrationSamples.peekFirst()[0]>1000000000L||vibrationSamples.size()>512))vibrationSamples.removeFirst();
        }
    }
    private final TriggerEventListener triggers=new TriggerEventListener(){
        @Override public void onTrigger(TriggerEvent event){
            Entry e=sensors.get(event.sensor);if(e==null||callback==null)return;
            e.armed=false;sample(e,event.values,event.timestamp,-2);
        }
    };
    private final SensorManager.DynamicSensorCallback dynamic=new SensorManager.DynamicSensorCallback(){
        @Override public void onDynamicSensorConnected(Sensor sensor){if(callback!=null&&inventory){add(sensor);republish();}}
        @Override public void onDynamicSensorDisconnected(Sensor sensor){
            Entry e=sensors.remove(sensor);if(selected==sensor)selected=null;if(e!=null&&manager!=null){
                manager.unregisterListener(MonitorSensors.this,sensor);
                if(e.armed)manager.cancelTriggerSensor(triggers,sensor);
                republish();
            }
        }
    };
    private void arm(Entry e){
        try{
            e.armed=manager.requestTriggerSensor(triggers,e.sensor);
            if(!e.armed)e.state="Unavailable";
        }catch(SecurityException ex){e.state="Permission required";}
        catch(RuntimeException ex){e.state="Unavailable";}
    }
    private void add(Sensor sensor){
        if(sensors.containsKey(sensor))return;
        Entry e=new Entry(nextId++,sensor);sensors.put(sensor,e);
        try{e.primary=sensor.equals(manager.getDefaultSensor(sensor.getType()));}catch(RuntimeException ignored){}
        if(inventory){e.state="Open to measure";return;}
        activate(e);
    }
    private void activate(Entry e){
        Sensor sensor=e.sensor;e.state="Waiting";
        if((sensor.getType()==Sensor.TYPE_STEP_COUNTER||sensor.getType()==Sensor.TYPE_STEP_DETECTOR)&&context.checkSelfPermission(android.Manifest.permission.ACTIVITY_RECOGNITION)!=android.content.pm.PackageManager.PERMISSION_GRANTED){e.state="Permission required";return;}
        if(sensor.getReportingMode()==Sensor.REPORTING_MODE_ONE_SHOT){arm(e);return;}
        try{
            if(!manager.registerListener(this,sensor,samplePeriod,0,ui))e.state="Unavailable";
        }catch(SecurityException ex){e.state="Permission required";}
        catch(RuntimeException ex){e.state="Unavailable";}
    }
    // The catalog contains metadata only. Opening a row activates exactly that
    // sensor object, including non-default and dynamic instances.
    void select(int id,boolean enabled){
        if(!inventory||callback==null||manager==null)return;
        manager.unregisterListener(this);
        for(Entry e:sensors.values()){
            if(e.armed)try{manager.cancelTriggerSensor(triggers,e.sensor);}catch(RuntimeException ignored){}
            e.armed=false;e.values=null;e.time=-1;e.samples=0;e.rate.clear();e.accuracy=-2;e.state="Open to measure";
        }
        selected=null;
        if(enabled)for(Entry e:sensors.values())if(e.id==id){selected=e.sensor;selectedAt=SystemClock.elapsedRealtimeNanos();activate(e);break;}
        republish();
    }
    int firstAvailable(int... types){if(manager!=null)for(int type:types)if(manager.getDefaultSensor(type)!=null)return type;return -1;}
    void start(Callback cb){start(cb,null);}
    void start(Callback cb,int[] types){start(cb,types,false);}
    void start(Callback cb,int[] types,boolean vibrationMode){start(cb,types,vibrationMode,false);}
    void start(Callback cb,int[] types,boolean vibrationMode,boolean acMode){
        stop();vibration=vibrationMode;magneticAC=acMode;callback=cb;nextId=0;lastRearm=0;inventory=types==null;samplePeriod=inventory?50000:magneticAC?5000:vibration?10000:20000;publishPeriod=inventory||magneticAC?250:100;
        if(manager!=null){
            try{
                if(types==null){
                    for(Sensor s:manager.getSensorList(Sensor.TYPE_ALL))add(s);
                    for(Sensor s:manager.getDynamicSensorList(Sensor.TYPE_ALL))add(s);
                    manager.registerDynamicSensorCallback(dynamic,ui);dynamicRegistered=true;
                }else for(int type:types){if(type<0)continue;Sensor s=manager.getDefaultSensor(type);if(s!=null)add(s);}
            }catch(RuntimeException ignored){}
        }
        publish.run();
    }
    void stop(){
        callback=null;ui.removeCallbacks(publish);
        if(manager!=null){
            try{manager.unregisterListener(this);}catch(RuntimeException ignored){}
            for(Entry e:new ArrayList<>(sensors.values()))if(e.armed)try{manager.cancelTriggerSensor(triggers,e.sensor);}catch(RuntimeException ignored){}
            if(dynamicRegistered)try{manager.unregisterDynamicSensorCallback(dynamic);}catch(RuntimeException ignored){}
        }
        dynamicRegistered=false;inventory=false;selected=null;sensors.clear();vibration=false;vibrationSamples.clear();magneticAC=false;ac.clear();
    }
    private void republish(){ui.removeCallbacks(publish);if(callback!=null)ui.post(publish);}
    private final Runnable publish=new Runnable(){
        @Override public void run(){
            Callback cb=callback;if(cb==null)return;
            long now=SystemClock.elapsedRealtimeNanos();JSONArray list=new JSONArray();
            boolean rearm=now-lastRearm>=1000000000L;if(rearm)lastRearm=now;
            for(Entry e:sensors.values()){
                Sensor s=e.sensor;JSONObject row=new JSONObject();
                put(row,"id",e.id);put(row,"name",s.getName());put(row,"vendor",s.getVendor());put(row,"type",s.getStringType());put(row,"typeId",s.getType());
                put(row,"mode",s.getReportingMode());put(row,"range",s.getMaximumRange());put(row,"resolution",s.getResolution());put(row,"power",s.getPower());put(row,"wakeUp",s.isWakeUpSensor());
                put(row,"primary",e.primary);put(row,"samples",e.samples);put(row,"minDelayUs",s.getMinDelay());put(row,"maxDelayUs",s.getMaxDelay());
                if(vibration&&s.getType()==Sensor.TYPE_LINEAR_ACCELERATION){
                    while(!vibrationSamples.isEmpty()&&now-vibrationSamples.peekFirst()[0]>1000000000L)vibrationSamples.removeFirst();
                    if(vibrationSamples.size()>=2){
                        double sum=0,peak=0;for(double[] point:vibrationSamples){sum+=point[1];peak=Math.max(peak,point[1]);}
                        put(row,"rms",Math.sqrt(sum/vibrationSamples.size()));put(row,"peak",Math.sqrt(peak));
                        JSONArray window=new JSONArray();
                        int stride=Math.max(1,(vibrationSamples.size()+126)/127),index=0;
                        for(double[] point:vibrationSamples){
                            if(index%stride==0||index==vibrationSamples.size()-1){
                                JSONArray xyz=new JSONArray();
                                xyz.put((Object)point[2]);xyz.put((Object)point[3]);xyz.put((Object)point[4]);window.put(xyz);
                            }
                            index++;
                        }
                        put(row,"vibrationWindow",window);
                        double span=(vibrationSamples.peekLast()[0]-vibrationSamples.peekFirst()[0])/1e9;
                        if(span>0)put(row,"sampleHz",(vibrationSamples.size()-1)/span);
                    }
                }
                if(magneticAC&&s.getType()==Sensor.TYPE_MAGNETIC_FIELD){
                    MagneticAC.Result r=ac.read(now);
                    put(row,"acState",s.getReportingMode()!=Sensor.REPORTING_MODE_CONTINUOUS?"Insufficient magnetic sampling rate":r.state);
                    if(Double.isFinite(r.rate))put(row,"sampleHz",r.rate);
                    if(s.getReportingMode()==Sensor.REPORTING_MODE_CONTINUOUS){
                        if(Double.isFinite(r.at50))put(row,"ac50",r.at50);
                        if(Double.isFinite(r.at60))put(row,"ac60",r.at60);
                    }
                }
                if(inventory&&s==selected&&s.getReportingMode()==Sensor.REPORTING_MODE_CONTINUOUS)put(row,"observedHz",e.rate.hertz(now));
                put(row,"values",e.values);put(row,"sampleMs",e.time<0?null:e.time/1e6);put(row,"ageMs",e.time<0?null:Math.max(0,(now-e.time)/1000000));put(row,"accuracy",e.accuracy);put(row,"state",e.state);list.put(row);
                // Trigger sensors deliver one event and disarm. Re-arm at most
                // once per second; preserve the last event and timestamp.
                if(rearm&&(!inventory||s==selected)&&s.getReportingMode()==Sensor.REPORTING_MODE_ONE_SHOT&&!e.armed&&"Reading".equals(e.state))arm(e);
            }
            cb.snapshot(list.toString());
            if(callback==cb&&(!inventory||selected!=null))ui.postDelayed(this,publishPeriod);
        }
    };
    @Override public void onSensorChanged(SensorEvent event){sample(sensors.get(event.sensor),event.values,event.timestamp,event.accuracy);}
    @Override public void onAccuracyChanged(Sensor sensor,int accuracy){Entry e=sensors.get(sensor);if(e!=null&&(!inventory||selected==sensor))e.accuracy=accuracy;}
}
