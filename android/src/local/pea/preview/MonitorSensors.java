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
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final Map<Sensor,Entry> sensors=new LinkedHashMap<>();
    private Callback callback;
    private int nextId;
    private boolean dynamicRegistered;
    private static final class Entry {
        final int id; final Sensor sensor;
        String state="Waiting"; JSONArray values; long time=-1;
        int accuracy=-2; boolean armed;
        Entry(int id,Sensor sensor){this.id=id;this.sensor=sensor;}
    }
    MonitorSensors(Context context){manager=context.getSystemService(SensorManager.class);}
    private static void put(JSONObject obj,String key,Object value){
        try{obj.put(key,value==null?JSONObject.NULL:value);}catch(org.json.JSONException ignored){}
    }
    private void sample(Entry e,float[] values,long time,int accuracy){
        if(callback==null||e==null)return;
        JSONArray a=new JSONArray();
        for(float v:values){try{a.put(Float.isFinite(v)?(Object)(double)v:JSONObject.NULL);}catch(RuntimeException ignored){}}
        e.values=a;e.time=time;e.accuracy=accuracy;e.state="Reading";
    }
    private final TriggerEventListener triggers=new TriggerEventListener(){
        @Override public void onTrigger(TriggerEvent event){
            Entry e=sensors.get(event.sensor);if(e==null||callback==null)return;
            e.armed=false;sample(e,event.values,event.timestamp,-2);
        }
    };
    private final SensorManager.DynamicSensorCallback dynamic=new SensorManager.DynamicSensorCallback(){
        @Override public void onDynamicSensorConnected(Sensor sensor){if(callback!=null)add(sensor);}
        @Override public void onDynamicSensorDisconnected(Sensor sensor){
            Entry e=sensors.remove(sensor);if(e!=null&&manager!=null){
                manager.unregisterListener(MonitorSensors.this,sensor);
                if(e.armed)manager.cancelTriggerSensor(triggers,sensor);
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
        if(sensor.getReportingMode()==Sensor.REPORTING_MODE_ONE_SHOT){arm(e);return;}
        try{
            if(!manager.registerListener(this,sensor,200000,0,ui))e.state="Unavailable";
        }catch(SecurityException ex){e.state="Permission required";}
        catch(RuntimeException ex){e.state="Unavailable";}
    }
    void start(Callback cb){
        stop();callback=cb;nextId=0;
        if(manager!=null){
            try{
                for(Sensor s:manager.getSensorList(Sensor.TYPE_ALL))add(s);
                for(Sensor s:manager.getDynamicSensorList(Sensor.TYPE_ALL))add(s);
                manager.registerDynamicSensorCallback(dynamic,ui);dynamicRegistered=true;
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
        dynamicRegistered=false;sensors.clear();
    }
    private final Runnable publish=new Runnable(){
        @Override public void run(){
            Callback cb=callback;if(cb==null)return;
            long now=SystemClock.elapsedRealtimeNanos();JSONArray list=new JSONArray();
            for(Entry e:sensors.values()){
                Sensor s=e.sensor;JSONObject row=new JSONObject();
                put(row,"id",e.id);put(row,"name",s.getName());put(row,"vendor",s.getVendor());put(row,"type",s.getStringType());put(row,"typeId",s.getType());
                put(row,"mode",s.getReportingMode());put(row,"range",s.getMaximumRange());put(row,"resolution",s.getResolution());put(row,"power",s.getPower());put(row,"wakeUp",s.isWakeUpSensor());
                put(row,"values",e.values);put(row,"ageMs",e.time<0?null:Math.max(0,(now-e.time)/1000000));put(row,"accuracy",e.accuracy);put(row,"state",e.state);list.put(row);
                // Trigger sensors deliver one event and disarm. Re-arm at most
                // once per UI update; preserve the last event and timestamp.
                if(s.getReportingMode()==Sensor.REPORTING_MODE_ONE_SHOT&&!e.armed&&"Reading".equals(e.state))arm(e);
            }
            cb.snapshot(list.toString());
            if(callback==cb)ui.postDelayed(this,1000);
        }
    };
    @Override public void onSensorChanged(SensorEvent event){sample(sensors.get(event.sensor),event.values,event.timestamp,event.accuracy);}
    @Override public void onAccuracyChanged(Sensor sensor,int accuracy){Entry e=sensors.get(sensor);if(e!=null)e.accuracy=accuracy;}
}
