package local.pea.preview;

import android.app.Activity;
import android.app.Instrumentation;
import android.os.Bundle;
import java.net.InetAddress;
import java.util.concurrent.atomic.AtomicBoolean;
import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;

final class FrameworkAcceptanceSmoke {
    static void run(Instrumentation t){
        Bundle out=new Bundle();
        try{
            if(!EmbeddedUpgradeSmoke.isolated(t.getTargetContext()))throw new SecurityException("Isolated verification only");
            NdefWorkspaceTest.main(new String[0]);
            out.putString("android_ndef_roundtrip","PASS");
            for(String addr:new String[]{"0.0.0.0","10.0.0.1","127.0.0.1","100.64.0.1","192.0.0.9","192.168.1.1","198.18.0.1","::1","fc00::1","2002:0808:0808::1","2001:db8::1","::ffff:192.168.1.1"}){
                if(StreamNetwork.publicAddress(InetAddress.getByName(addr)))throw new AssertionError("Blocked address accepted");
            }
            for(String addr:new String[]{"8.8.8.8","2001:4860:4860::8888","::ffff:8.8.8.8"}){
                if(!StreamNetwork.publicAddress(InetAddress.getByName(addr)))throw new AssertionError("Public address rejected");
            }
            out.putString("android_network_address_contract","PASS");
            Context app=t.getTargetContext();
            if(app.checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED||
                app.checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED)
                throw new AssertionError("Denied fixture must have no camera or microphone grant");
            MorseAudio audio=new MorseAudio(app);MorseLight camera=new MorseLight(app);
            AtomicBoolean mic=new AtomicBoolean(),cam=new AtomicBoolean();
            try{
                t.runOnMainSync(()->audio.start("",true,20000,value->{
                    if(value.optBoolean("done")&&"Microphone permission required".equals(value.optString("state")))mic.set(true);
                }));
                RuntimeSchedulerSmoke.waitFor(mic::get,"Denied microphone controller",5000);
                t.runOnMainSync(()->camera.start("",true,value->{
                    if(value.optBoolean("done")&&"Camera permission required".equals(value.optString("state")))cam.set(true);
                }));
                RuntimeSchedulerSmoke.waitFor(cam::get,"Denied camera controller",8000);
                out.putString("native_camera_microphone_denial","PASS");
            }finally{t.runOnMainSync(()->{audio.destroy();camera.destroy();});}
            t.finish(Activity.RESULT_OK,out);
        }catch(Throwable failure){out.putString("failure",failure.toString());t.finish(Activity.RESULT_CANCELED,out);}
    }
}
