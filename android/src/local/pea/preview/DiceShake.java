package local.pea.preview;

import android.content.Context;
import android.app.Activity;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;

/** Only foreground Chance and RSS reader screens subscribe. Raw sensor samples never leave Android. */
final class DiceShake implements SensorEventListener {
    private final Activity activity;
    private final SensorManager manager;
    private final Sensor sensor,gravitySensor;
    interface Callback {void shake(double strength,double x,double y,double z);}
    private Callback callback;
    private ShakeDetector detector;
    DiceShake(Activity c){
        activity=c;
        manager=(SensorManager)c.getSystemService(Context.SENSOR_SERVICE);
        sensor=manager==null?null:manager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
        gravitySensor=manager==null?null:manager.getDefaultSensor(Sensor.TYPE_GRAVITY);
    }
    boolean available(){return sensor!=null;}
    boolean start(Callback cb){
        stop();if(sensor==null)return false;
        callback=cb;detector=new ShakeDetector();
        try{
            if(manager.registerListener(this,sensor,SensorManager.SENSOR_DELAY_GAME)){
                if(gravitySensor!=null)try{manager.registerListener(this,gravitySensor,SensorManager.SENSOR_DELAY_GAME);}catch(RuntimeException ignored){}
                return true;
            }
        }catch(RuntimeException ignored){}
        stop();return false;
    }
    void stop(){
        if(manager!=null&&callback!=null)manager.unregisterListener(this);
        callback=null;detector=null;
    }
    @Override public void onSensorChanged(SensorEvent event){
        if(callback==null||detector==null||event.values.length<3)return;
        long millis=event.timestamp/1000000;
        if(event.sensor==gravitySensor){
            detector.gravity(millis,event.values[0],event.values[1],event.values[2]);return;
        }
        if(event.sensor==sensor&&detector.sample(millis,event.values[0],event.values[1],event.values[2])){
            int r=activity.getWindowManager().getDefaultDisplay().getRotation();
            double[] v=ShakeDetector.screenVector(detector.x(),detector.y(),detector.z(),r);
            callback.shake(detector.strength(),v[0],v[1],v[2]);
        }
    }

    @Override public void onAccuracyChanged(Sensor s,int accuracy){}
}
