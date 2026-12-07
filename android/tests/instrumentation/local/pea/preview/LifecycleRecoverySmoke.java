package local.pea.preview;

import android.app.Activity;
import android.app.Application;
import android.app.Instrumentation;
import android.content.Intent;
import android.os.Bundle;
import android.view.View;
import android.view.ViewGroup;
import android.widget.Button;
import java.net.InetAddress;
import java.net.InetSocketAddress;
import java.net.ServerSocket;
import java.util.concurrent.atomic.AtomicReference;

/** Real isolated loopback contention and Activity recreation. No production data. */
final class LifecycleRecoverySmoke {
    static void run(Instrumentation test){
        Bundle report=new Bundle();
        if(!BuildConfig.VERIFICATION){
            report.putString("blocked","Verification package required");
            test.finish(Activity.RESULT_CANCELED,report);return;
        }
        if(test.getTargetContext().getSystemService(android.app.KeyguardManager.class).isDeviceLocked()){
            report.putString("blocked","Device locked");
            test.finish(Activity.RESULT_CANCELED,report);return;
        }
        AtomicReference<MainActivity> current=new AtomicReference<>();
        Application app=(Application)test.getTargetContext().getApplicationContext();
        Application.ActivityLifecycleCallbacks observer=new Application.ActivityLifecycleCallbacks(){
            public void onActivityCreated(Activity a,Bundle b){if(a instanceof MainActivity){current.set((MainActivity)a);a.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);}}
            public void onActivityStarted(Activity a){}
            public void onActivityResumed(Activity a){if(a instanceof MainActivity)current.set((MainActivity)a);}
            public void onActivityPaused(Activity a){}
            public void onActivityStopped(Activity a){}
            public void onActivitySaveInstanceState(Activity a,Bundle b){}
            public void onActivityDestroyed(Activity a){}
        };
        try(ServerSocket occupied=new ServerSocket()){
            occupied.bind(new InetSocketAddress(InetAddress.getByName("127.0.0.1"),BuildConfig.RUNTIME_PORT));
            test.runOnMainSync(()->app.registerActivityLifecycleCallbacks(observer));
            Intent start=new Intent(Intent.ACTION_MAIN).setClassName(test.getTargetContext().getPackageName(),"local.pea.preview.MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            MainActivity first=(MainActivity)test.startActivitySync(start);
            NativeLauncherSmoke.awaitLong(()->NativeLauncherSmoke.home(test,first)||failed(test,first),"Initial home or runtime failure",30000);
            if(!failed(test,first))invoke(test,first,"openRoute",String.class,"/games/");
            NativeLauncherSmoke.awaitLong(()->failed(test,first),"Real bind failure",30000);
            press(test,first,"Home","Home");
            NativeLauncherSmoke.awaitLong(()->NativeLauncherSmoke.home(test,first)&&NativeLauncherSmoke.read(test,()->NativeLauncherSmoke.web(first)==null),"Return to native home",15000);
            report.putString("startup_bind_failure_home","PASS");
            Intent a=share("mnml synthetic share A");
            Intent b=share("mnml synthetic share B");
            invoke(test,first,"onNewIntent",Intent.class,a);
            NativeLauncherSmoke.awaitLong(()->failed(test,first),"Capture startup bind failure",30000);
            invoke(test,first,"onNewIntent",Intent.class,b);
            if(!NativeLauncherSmoke.read(test,()->((CaptureAdmission)NativeLauncherSmoke.field(first,"notesCapture")).pending()))throw new AssertionError("Lost first share");
            test.runOnMainSync(first::recreate);
            NativeLauncherSmoke.awaitLong(()->current.get()!=first&&failed(test,current.get()),"Recreate with unconsumed share",30000);
            MainActivity second=current.get();
            if(!NativeLauncherSmoke.read(test,()->((CaptureAdmission)NativeLauncherSmoke.field(second,"notesCapture")).pending()))throw new AssertionError("Capture not retained");
            occupied.close();
            // The first successful bind still cannot navigate if the cookie
            // completion reports failure. Exercise that boundary in the
            // verification build only, then retry with the real callback.
            MainActivity.verificationRejectCookie=true;
            press(test,second,"Retry","Riprova");
            NativeLauncherSmoke.awaitLong(()->failed(test,second),"Cookie failure recovery",30000);
            MainActivity.verificationRejectCookie=false;
            press(test,second,"Retry","Riprova");
            NativeLauncherSmoke.awaitLong(()->NativeLauncherSmoke.ready(test,second,"/planner/edit/")&&"true".equals(NativeLauncherSmoke.js(test,second,
                "typeof ready!=='undefined'&&ready&&document.querySelector('#blocks').textContent.includes('mnml synthetic share A')&&!document.querySelector('#blocks').textContent.includes('mnml synthetic share B')")),"Only A populates the editor",30000);
            if(NativeLauncherSmoke.read(test,()->((CaptureAdmission)NativeLauncherSmoke.field(second,"notesCapture")).pending()))throw new AssertionError("Capture remains pending");
            report.putString("cookie_failure_and_deliberate_retry","PASS");
            report.putString("first_share_retained_second_rejected","PASS");
            // Recreation intentionally discards unsaved editor state; it
            // must not read the original ACTION_SEND from the framework again.
            test.runOnMainSync(second::recreate);
            NativeLauncherSmoke.awaitLong(()->current.get()!=second&&NativeLauncherSmoke.ready(test,current.get(),"/planner/"),"Safe collection recreation",30000);
            MainActivity third=current.get();
            if(NativeLauncherSmoke.read(test,()->((CaptureAdmission)NativeLauncherSmoke.field(third,"notesCapture")).pending()))throw new AssertionError("Replayed consumed share");
            if(!"true".equals(NativeLauncherSmoke.js(test,third,"!document.body.textContent.includes('mnml synthetic share A')")))throw new AssertionError("Unsaved share persisted");
            report.putString("no_capture_replay_or_unsaved_editor_restore","PASS");
            invoke(test,third,"openRoute",String.class,"/tools/#communicator");
            NativeLauncherSmoke.awaitLong(()->NativeLauncherSmoke.ready(test,third,"/tools/#communicator"),"Tools session route",15000);
            test.runOnMainSync(third::recreate);
            NativeLauncherSmoke.awaitLong(()->current.get()!=third&&NativeLauncherSmoke.ready(test,current.get(),"/tools/"),"Recreate safe Tools root",30000);
            report.putString("volatile_route_not_restored","PASS");
            test.finish(Activity.RESULT_OK,report);
        }catch(Throwable failure){
            report.putString("failure",failure.toString());
            MainActivity observed=current.get();
            if(observed!=null)try{
                report.putString("synthetic_route",NativeLauncherSmoke.read(test,()->NativeLauncherSmoke.web(observed)==null?"native":String.valueOf(NativeLauncherSmoke.web(observed).getUrl())));
                report.putString("synthetic_last_route",String.valueOf(NativeLauncherSmoke.read(test,()->NativeLauncherSmoke.field(observed,"lastTrustedPage"))));
            }catch(Throwable ignored){}
            test.finish(Activity.RESULT_CANCELED,report);
        }finally{
            MainActivity.verificationRejectCookie=false;
            test.runOnMainSync(()->app.unregisterActivityLifecycleCallbacks(observer));
        }
    }
    private static Intent share(String text){return new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT,text);}
    private static boolean failed(Instrumentation t,MainActivity a){return a!=null&&NativeLauncherSmoke.read(t,()->NativeLauncherSmoke.field(a,"startupRecovery")!=null);}
    private static void invoke(Instrumentation t,MainActivity a,String name,Class<?> type,Object value){
        NativeLauncherSmoke.read(t,()->{java.lang.reflect.Method method=MainActivity.class.getDeclaredMethod(name,type);method.setAccessible(true);method.invoke(a,value);return true;});
    }
    private static Button find(View v,String en,String it){
        if(v instanceof Button&&(en.contentEquals(((Button)v).getText())||it.contentEquals(((Button)v).getText())))return (Button)v;
        if(v instanceof ViewGroup){ViewGroup g=(ViewGroup)v;for(int i=0;i<g.getChildCount();i++){Button b=find(g.getChildAt(i),en,it);if(b!=null)return b;}}
        return null;
    }
    private static void press(Instrumentation t,MainActivity a,String en,String it){
        if(!NativeLauncherSmoke.read(t,()->{Button b=find((View)NativeLauncherSmoke.field(a,"startupRecovery"),en,it);return b!=null&&b.performClick();}))throw new AssertionError("Missing recovery action "+en);
    }
}
