package local.pea.preview;

import android.app.Service;
import android.content.Intent;
import android.os.*;
import com.chaquo.python.Python;
import com.chaquo.python.android.AndroidPlatform;

/** Test-only isolated interpreter lifecycle. No user data or network job. */
public final class ProfilePythonWorker extends Service {
    private final Handler ui=new Handler(Looper.getMainLooper());
    private boolean running;
    private final Runnable exit=()->android.os.Process.killProcess(android.os.Process.myPid());
    private final Messenger endpoint=new Messenger(new Handler(Looper.getMainLooper()){
        @Override public void handleMessage(Message message){
            if(message.what!=1||message.replyTo==null||running)return;
            Messenger reply=message.replyTo;running=true;
            new Thread(()->{
                boolean ok=false;
                try{
                    if(!Python.isStarted())Python.start(new AndroidPlatform(getApplicationContext()));
                    Python.getInstance().getModule("yt_dlp");ok=true;
                }catch(Throwable ignored){}
                final boolean result=ok;
                ui.post(()->{running=false;try{reply.send(Message.obtain(null,result?2:3));}catch(RemoteException ignored){}});
            },"mnml-profile-python").start();
        }
    });
    @Override public IBinder onBind(Intent intent){ui.removeCallbacks(exit);return endpoint.getBinder();}
    @Override public boolean onUnbind(Intent intent){ui.postDelayed(exit,2000);return false;}
    @Override public void onDestroy(){ui.removeCallbacks(exit);ui.postDelayed(exit,500);super.onDestroy();}
}
