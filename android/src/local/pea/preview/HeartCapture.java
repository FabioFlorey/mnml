package local.pea.preview;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Handler;
import android.os.HandlerThread;
import android.os.Looper;
import android.os.SystemClock;
import org.json.JSONArray;
import org.json.JSONObject;

/** One foreground recording. Hardware timestamps remain integer nanoseconds. */
final class HeartCapture {
    interface Callback {void update(JSONObject data);}
    private final SensorManager sensors;
    private final Handler ui=new Handler(Looper.getMainLooper());
    private Session active;
    HeartCapture(Context context){sensors=context.getSystemService(SensorManager.class);}
    private static void put(JSONObject o,String key,Object value){
        try{o.put(key,value);}catch(org.json.JSONException e){throw new IllegalStateException(e);}
    }
    void start(int duration,Callback callback){
        stop();
        if(duration!=30&&duration!=60&&duration!=120)return;
        Session s=new Session(duration,callback);active=s;s.thread.start();
        s.worker=new Handler(s.thread.getLooper());s.worker.post(s::begin);
    }
    void stop(){
        Session s=active;active=null;
        if(s!=null){s.cancelled=true;if(sensors!=null)sensors.unregisterListener(s);s.worker.removeCallbacksAndMessages(null);s.thread.quitSafely();}
    }
    private final class Session implements SensorEventListener {
        final HandlerThread thread=new HandlerThread("mnml-heart");
        final Callback callback;
        final int duration;
        Handler worker;
        volatile boolean cancelled;
        boolean done,gyro;
        long origin,end,lastA=-1,lastG=-1;
        int sequence,anomalies,count;
        JSONArray acc=new JSONArray(),rot=new JSONArray();
        Session(int duration,Callback callback){this.duration=duration;this.callback=callback;}
        void emit(JSONObject value,boolean finalMessage){
            ui.post(()->{if(active!=this||cancelled)return;if(finalMessage)active=null;callback.update(value);});
        }
        void begin(){
            if(cancelled)return;
            Sensor a=sensors==null?null:sensors.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
            Sensor g=sensors==null?null:sensors.getDefaultSensor(Sensor.TYPE_GYROSCOPE);
            origin=SystemClock.elapsedRealtimeNanos();end=origin+(duration+3L)*1000000000L;
            try{
                if(a==null||!sensors.registerListener(this,a,5000,0,worker)){finish("Accelerometer unavailable");return;}
                try{gyro=g!=null&&sensors.registerListener(this,g,5000,0,worker);}catch(RuntimeException ignored){gyro=false;}
                if(cancelled){sensors.unregisterListener(this);worker.removeCallbacksAndMessages(null);thread.quitSafely();return;}
                JSONObject info=new JSONObject();put(info,"state","Preparing measurement");put(info,"device",android.os.Build.MODEL);
                put(info,"duration",duration);put(info,"settling",3);put(info,"gyro",gyro);
                put(info,"accResolution",a.getResolution());if(gyro)put(info,"gyroResolution",g.getResolution());
                emit(info,false);worker.postDelayed(tick,250);
            }catch(RuntimeException e){finish("Sensor unavailable");}
        }
        @Override public void onSensorChanged(SensorEvent event){
            if(cancelled||done||event.values.length<3||event.timestamp<origin||event.timestamp>end)return;
            boolean a=event.sensor.getType()==Sensor.TYPE_ACCELEROMETER;
            if(!a&&event.sensor.getType()!=Sensor.TYPE_GYROSCOPE)return;
            long previous=a?lastA:lastG;
            if(event.timestamp<=previous){anomalies++;return;}
            if(a)lastA=event.timestamp;else lastG=event.timestamp;
            if(++count>150000){finish("Sampling limit reached");return;}
            JSONArray row=new JSONArray();row.put(event.timestamp-origin);
            boolean clipped=false;float range=event.sensor.getMaximumRange();
            for(int i=0;i<3;i++){float v=event.values[i];if(!Float.isFinite(v)){anomalies++;return;}row.put((Object)Double.valueOf(v));clipped|=range>0&&Math.abs(v)>=range*.98;}
            row.put(event.accuracy);row.put(clipped);
            (a?acc:rot).put(row);
        }
        @Override public void onAccuracyChanged(Sensor sensor,int accuracy){}
        final Runnable tick=new Runnable(){@Override public void run(){
            if(cancelled||done)return;
            if(SystemClock.elapsedRealtimeNanos()>=end){finish("Processing");return;}
            flush("Recording",false);worker.postDelayed(this,250);
        }};
        void flush(String state,boolean finished){
            JSONObject o=new JSONObject();put(o,"state",state);put(o,"sequence",sequence++);
            put(o,"elapsed",Math.min(duration+3,Math.max(0,(SystemClock.elapsedRealtimeNanos()-origin)/1e9)));
            put(o,"accelerometer",acc);put(o,"gyroscope",rot);put(o,"anomalies",anomalies);put(o,"done",finished);
            acc=new JSONArray();rot=new JSONArray();emit(o,finished);
        }
        void finish(String state){
            if(done)return;done=true;
            if(sensors!=null)sensors.unregisterListener(this);worker.removeCallbacksAndMessages(null);
            if(!cancelled)flush(state,true);thread.quitSafely();
        }
    }
}
