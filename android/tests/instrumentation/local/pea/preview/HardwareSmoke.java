package local.pea.preview;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.nfc.NfcAdapter;
import android.os.*;
import android.view.KeyEvent;
import android.view.WindowManager;
import java.util.concurrent.atomic.*;
import org.json.*;
import static local.pea.preview.NativeLauncherSmoke.*;

/** Foreground single-device hardware smoke. Only aggregate success flags;
 * no image, PCM, decoded Morse text, peer identifiers or sensor values logged. */
final class HardwareSmoke {
    private static Object inspect(Object owner,String name){
        try{java.lang.reflect.Field f=owner.getClass().getDeclaredField(name);f.setAccessible(true);return f.get(owner);}
        catch(ReflectiveOperationException e){throw new AssertionError(e);}
    }
    static void run(Instrumentation test,boolean denied){
        Bundle out=new Bundle();Context app=test.getTargetContext();MainActivity a=null;
        if(!app.getPackageName().endsWith(".runtimepilot")){
            out.putString("failure","Not isolated pilot");test.finish(Activity.RESULT_CANCELED,out);return;
        }
        MonitorSensors sensors=new MonitorSensors(app);
        MorseAudio audio=new MorseAudio(app);
        MorseLight optical=new MorseLight(app);
        MonitorInstruments sound=new MonitorInstruments(app);
        MeshRadio mesh=new MeshRadio(app);
        try{
            Intent i=new Intent(Intent.ACTION_MAIN).setClassName(app.getPackageName(),"local.pea.preview.MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            a=(MainActivity)test.startActivitySync(i);final MainActivity activity=a;
            test.runOnMainSync(()->activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON));
            awaitLong(()->home(test,activity)&&read(test,()->activity.hasWindowFocus()),"Pilot foreground",20000);
            // Exercise the actual OS back event rather than invoking the Java
            // legacy callback directly.
            click(test,activity,"Settings","Impostazioni");
            awaitLong(()->ready(test,activity,"/settings/"),"Settings",20000);
            test.sendKeyDownUpSync(KeyEvent.KEYCODE_BACK);
            awaitLong(()->home(test,activity),"System Back returned to launcher",20000);
            out.putString("system_back_navigation","PASS");
            AtomicBoolean mic=new AtomicBoolean(),cam=new AtomicBoolean();
            if(denied){
                if(app.checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED||
                   app.checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED)
                    throw new AssertionError("Denied fixture must have no grants");
                test.runOnMainSync(()->audio.start("",true,20000,value->{
                    if(value.optBoolean("done")&&"Microphone permission required".equals(value.optString("state")))mic.set(true);
                }));
                awaitLong(mic::get,"Denied microphone acquisition",5000);
                test.runOnMainSync(()->optical.start("",true,value->{
                    if(value.optBoolean("done")&&"Camera permission required".equals(value.optString("state")))cam.set(true);
                }));
                awaitLong(cam::get,"Denied camera acquisition",8000);
                out.putString("camera_microphone_denial","PASS");
                if(mesh.allowed())throw new AssertionError("Expected ungranted nearby permissions");
                AtomicBoolean prepared=new AtomicBoolean(),rejected=new AtomicBoolean();
                test.runOnMainSync(()->mesh.prepare(value->{if(value.optBoolean("sessionReady"))prepared.set(true);
                    if("Permission required".equals(value.optString("state")))rejected.set(true);}));
                awaitLong(prepared::get,"Ephemeral radio fixture",15000);
                test.runOnMainSync(mesh::start);
                awaitLong(rejected::get,"Bluetooth permission denial",5000);
                out.putString("radio_permission_denial","PASS");
            }else{
                AtomicBoolean accel=new AtomicBoolean();AtomicInteger sensorUpdates=new AtomicInteger();
                test.runOnMainSync(()->sensors.start(raw->{
                    try{JSONArray rows=new JSONArray(raw);
                        for(int j=0;j<rows.length();j++){
                            JSONObject row=rows.getJSONObject(j);
                            if(row.optInt("typeId")==Sensor.TYPE_ACCELEROMETER&&row.optLong("samples")>=5){
                                JSONArray values=row.optJSONArray("values");
                                if(values!=null&&values.length()>=3&&!values.isNull(0)&&!values.isNull(1)&&!values.isNull(2)){accel.set(true);sensorUpdates.incrementAndGet();}
                            }
                        }
                    }catch(JSONException ignored){}
                },new int[]{Sensor.TYPE_ACCELEROMETER}));
                awaitLong(accel::get,"Physical accelerometer samples",6000);
                test.runOnMainSync(sensors::stop);
                int seen=sensorUpdates.get();SystemClock.sleep(350);
                if(sensorUpdates.get()!=seen)throw new AssertionError("Sensor callback after stop");
                out.putString("accelerometer_acquisition_and_stop","PASS");
                // Amplitude-only diagnostic. No raw samples retained or
                // exported, and no amplitude values are printed.
                test.runOnMainSync(()->sound.start("sound",value->{if(value.has("sampleMs")&&value.has("rmsDbfs"))mic.set(true);}));
                awaitLong(mic::get,"Physical microphone sampling",8000);
                Object soundSession=read(test,()->inspect(sound,"sound"));
                test.runOnMainSync(sound::stop);
                awaitLong(()->{synchronized(soundSession){return inspect(soundSession,"record")==null;}},"Microphone release",5000);
                out.putString("microphone_acquisition_and_release","PASS");
                test.runOnMainSync(()->optical.start("",true,value->{if("Listening".equals(value.optString("state")))cam.set(true);}));
                awaitLong(cam::get,"Physical optical camera frames",12000);
                MorseLight.Session session=optical.active;
                test.runOnMainSync(optical::stop);
                awaitLong(()->{
                    AtomicBoolean released=new AtomicBoolean();java.util.concurrent.CountDownLatch latch=new java.util.concurrent.CountDownLatch(1);
                    optical.worker.post(()->{released.set(session.device==null&&session.reader==null&&session.capture==null);latch.countDown();});
                    try{return latch.await(1,java.util.concurrent.TimeUnit.SECONDS)&&released.get();}catch(InterruptedException e){Thread.currentThread().interrupt();return false;}
                },"Camera release",5000);
                out.putString("optical_camera_acquisition_and_release","PASS");
                if(!read(test,()->activity.hasWindowFocus()))throw new AssertionError("Lost foreground during hardware test");
                NfcAdapter adapter=NfcAdapter.getDefaultAdapter(app);
                out.putString("nfc_adapter",adapter==null?"ABSENT":adapter.isEnabled()?"ENABLED":"DISABLED");
                out.putString("nfc_hce_feature",String.valueOf(app.getPackageManager().hasSystemFeature(PackageManager.FEATURE_NFC_HOST_CARD_EMULATION)));
                // Actual NFC RF transfer requires another device or tag.
                out.putString("nfc_over_air","NOT_TESTED_NO_PEER");
                out.putString("bluetooth_over_air","NOT_TESTED_NO_PEER");
            }
            test.finish(Activity.RESULT_OK,out);
        }catch(Throwable failure){out.putString("failure",failure.toString());test.finish(Activity.RESULT_CANCELED,out);}
        finally{
            test.runOnMainSync(()->{sensors.stop();sound.destroy();audio.destroy();optical.destroy();mesh.stop();});
        }
    }
}
