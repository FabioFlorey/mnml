package local.pea.preview;

import android.app.Activity;
import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.view.Surface;

/** Foreground-only gravity input for the Tetris camera. No sensor samples are stored. */
final class TetrisTilt implements SensorEventListener {
    interface Callback { void sample(double roll, double pitch); }
    private final Activity activity;
    private final SensorManager manager;
    private final Sensor sensor;
    interface PoseCallback { void sample(double x,double y,double z); }
    private Callback callback;
    private PoseCallback poseCallback;
    private boolean calibrated,absolute;
    private int rotation=-1;
    private double roll0,pitch0,roll,pitch,sentRoll,sentPitch;
    private long last;
    TetrisTilt(Activity activity) {
        this.activity=activity;
        manager=(SensorManager)activity.getSystemService(Context.SENSOR_SERVICE);
        Sensor gravity=manager==null?null:manager.getDefaultSensor(Sensor.TYPE_GRAVITY);
        sensor=gravity!=null?gravity:manager==null?null:manager.getDefaultSensor(Sensor.TYPE_ACCELEROMETER);
    }
    boolean available(){return sensor!=null;}
    boolean start(Callback cb){return start(cb,false);}
    boolean start(Callback cb,boolean absolute){
        stop();this.absolute=absolute;
        if(sensor==null)return false;
        callback=cb;
        try{if(manager.registerListener(this,sensor,33333))return true;}catch(RuntimeException ignored){}
        stop();return false;
    }
    boolean startPose(PoseCallback cb){
        stop();
        if(sensor==null)return false;
        poseCallback=cb;
        try{if(manager.registerListener(this,sensor,33333))return true;}catch(RuntimeException ignored){}
        stop();return false;
    }
    void stop(){
        if(manager!=null&&(callback!=null||poseCallback!=null))manager.unregisterListener(this);
        callback=null;poseCallback=null;calibrated=false;rotation=-1;last=0;roll=pitch=roll0=pitch0=0;
    }
    private static double delta(double a,double b){return Math.atan2(Math.sin(a-b),Math.cos(a-b));}
    @Override public void onSensorChanged(SensorEvent event){
        if((callback==null&&poseCallback==null)||event.sensor!=sensor||event.values.length<3)return;
        if(last!=0&&event.timestamp-last<30000000L)return;
        last=event.timestamp;
        double x=event.values[0],y=event.values[1],z=event.values[2];
        double norm=Math.sqrt(x*x+y*y+z*z);
        if(!Double.isFinite(norm)||norm<5||norm>15)return;
        int r=activity.getWindowManager().getDefaultDisplay().getRotation();
        double sx=x,sy=y;
        if(r==Surface.ROTATION_90){sx=y;sy=-x;}
        else if(r==Surface.ROTATION_180){sx=-x;sy=-y;}
        else if(r==Surface.ROTATION_270){sx=-y;sy=x;}
        if(poseCallback!=null){
            // A gravity sensor is preferred; reject strong linear acceleration
            // when only the accelerometer is available.
            if(sensor.getType()==Sensor.TYPE_ACCELEROMETER&&Math.abs(norm-9.80665)>1.5)return;
            poseCallback.sample(sx/norm,sy/norm,z/norm);
            return;
        }
        if(absolute){
            double a=Math.toDegrees(Math.asin(Math.max(-1,Math.min(1,sx/norm))));
            double b=Math.toDegrees(Math.asin(Math.max(-1,Math.min(1,-sy/norm))));
            if(!calibrated||r!=rotation){roll=a;pitch=b;calibrated=false;rotation=r;}
            else{roll+=.24*(a-roll);pitch+=.24*(b-pitch);}
            if(!calibrated||Math.abs(roll-sentRoll)>=.25||Math.abs(pitch-sentPitch)>=.25||Math.abs(roll)<.5&&Math.abs(pitch)<.5&&(sentRoll!=0||sentPitch!=0)){
                if(Math.abs(roll)<.5&&Math.abs(pitch)<.5){roll=0;pitch=0;}
                calibrated=true;sentRoll=roll;sentPitch=pitch;callback.sample(roll,pitch);
            }
            return;
        }
        double a=Math.atan2(sx,Math.hypot(sy,z)),b=Math.atan2(z,sy);
        boolean recalibrate=!calibrated||r!=rotation;
        if(recalibrate){roll0=a;pitch0=b;roll=pitch=0;calibrated=true;rotation=r;}
        double targetRoll=Math.toDegrees(delta(a,roll0)),targetPitch=Math.toDegrees(delta(b,pitch0));
        roll+=.24*(Math.max(-45,Math.min(45,targetRoll))-roll);
        pitch+=.24*(Math.max(-45,Math.min(45,targetPitch))-pitch);
        if(recalibrate||Math.abs(roll-sentRoll)>=.36||Math.abs(pitch-sentPitch)>=.38){
            sentRoll=roll;sentPitch=pitch;callback.sample(roll,pitch);
        }
    }
    @Override public void onAccuracyChanged(Sensor sensor,int accuracy){}
}
