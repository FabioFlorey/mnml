package local.pea.preview;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import androidx.media3.common.Player;
import androidx.media3.exoplayer.ExoPlayer;
import java.lang.reflect.Field;
import java.net.InetAddress;

public final class StreamSmokeInstrumentation extends Instrumentation {
    @Override public void onCreate(Bundle args){super.onCreate(args);start();}
    @Override public void onStart(){
        Bundle result=new Bundle();
        Activity activity=null;
        try{
            for(String address:new String[]{"127.0.0.1","10.0.0.1","192.168.1.1","169.254.169.254","::1","fc00::1","fe80::1","::ffff:192.168.1.1","100.64.0.1","2001:db8::1"}){
                if(StreamNetwork.publicAddress(InetAddress.getByName(address)))throw new AssertionError("Private address accepted");
            }
            if(!StreamNetwork.publicAddress(InetAddress.getByName("8.8.8.8")))throw new AssertionError("Public address rejected");
            result.putString("address_policy","PASS");
            Intent intent=new Intent(Intent.ACTION_MAIN).setClassName(getTargetContext().getPackageName(),"local.pea.preview.MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            activity=startActivitySync(intent);
            final Activity a=activity;
            waitForIdleSync();
            runOnMainSync(()->a.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON));
            String[][] fixtures={
                {"HLS","https://devstreaming-cdn.apple.com/videos/streaming/examples/bipbop_16x9/bipbop_16x9_variant.m3u8","hls",""},
                {"DASH","https://storage.googleapis.com/wvmedia/clear/h264/tears/tears.mpd","dash",""},
                {"Widevine","https://storage.googleapis.com/wvmedia/cenc/h264/tears/tears.mpd","dash","https://proxy.uat.widevine.com/proxy?video_id=2015_tears&provider=widevine_test"}
            };
            boolean ok=true;
            for(String[] fixture:fixtures){
                String outcome=play(a,fixture);
                result.putString(fixture[0],outcome);
                Bundle step=new Bundle();step.putString("stream",fixture[0]);step.putString("result",outcome);sendStatus(1,step);
                if(!outcome.equals("PASS"))ok=false;
            }
            finish(ok?Activity.RESULT_OK:Activity.RESULT_CANCELED,result);
        }catch(Throwable failure){result.putString("failure",failure.toString());finish(Activity.RESULT_CANCELED,result);}
    }
    private String play(Activity activity,String[] f)throws Exception{
        final RssStreamPlayer[] host=new RssStreamPlayer[1];
        final ExoPlayer[] player=new ExoPlayer[1];
        final Throwable[] error=new Throwable[1];
        Field field=RssStreamPlayer.class.getDeclaredField("player");field.setAccessible(true);
        try{
            runOnMainSync(()->{
                try{
                    host[0]=new RssStreamPlayer(activity);
                    host[0].start(f[1],f[2],f[3],f[0],0xff111111,0xffffffff,0xffff5ca8,false,()->{});
                    player[0]=(ExoPlayer)field.get(host[0]);player[0].setVolume(0f);
                }catch(Throwable e){error[0]=e;}
            });
            if(error[0]!=null)return "START FAILED: "+error[0].getClass().getSimpleName();
            long until=SystemClock.elapsedRealtime()+25000;
            final String[] state={""};
            while(SystemClock.elapsedRealtime()<until){
                runOnMainSync(()->{
                    ExoPlayer p=player[0];
                    if(p.getPlayerError()!=null)state[0]="ERROR: "+p.getPlayerError().getErrorCodeName();
                    else if(p.getPlaybackState()==Player.STATE_READY&&p.getCurrentPosition()>1200&&p.getVideoSize().width>0)state[0]="PASS";
                });
                if(!state[0].isEmpty())return state[0];
                SystemClock.sleep(250);
            }
            return "TIMEOUT";
        }finally{runOnMainSync(()->{if(host[0]!=null)host[0].close();});}
    }
}
