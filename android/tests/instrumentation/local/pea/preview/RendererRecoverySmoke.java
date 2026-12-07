package local.pea.preview;

import android.app.Activity;
import android.app.Application;
import android.app.Instrumentation;
import android.content.Intent;
import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.WebView;
import android.webkit.WebViewRenderProcess;
import android.widget.TextView;
import java.lang.reflect.Field;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;

/** Test-only deliberate renderer reclamation, exclusively on idle screens. */
final class RendererRecoverySmoke {
    static void run(Instrumentation test) {
        Bundle report=new Bundle();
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
        try {
            if(test.getTargetContext().getSystemService(android.app.KeyguardManager.class).isDeviceLocked()){
                report.putString("blocked","Device locked; foreground renderer test requires an unlocked handset");
                test.finish(Activity.RESULT_CANCELED,report);return;
            }
            test.runOnMainSync(()->app.registerActivityLifecycleCallbacks(observer));
            Intent intent=new Intent(Intent.ACTION_MAIN).setClassName(test.getTargetContext().getPackageName(),"local.pea.preview.MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            test.startActivitySync(intent);
            waitFor(()->nativeHome(test,current.get()),"Initial native launcher");
            MainActivity first=current.get();
            navigate(test,first,"/games/");
            waitFor(()->ready(test,first,"/games/"),"Games page");
            terminate(test,first);
            waitFor(()->current.get()!=first&&ready(test,current.get(),"/games/"),"Restored Games after renderer termination");
            report.putString("route_recovery","PASS");
            MainActivity second=current.get();
            navigate(test,second,"/codes/");
            waitFor(()->ready(test,second,"/codes/"),"Codes page");
            terminate(test,second);
            waitFor(()->current.get()!=second&&nativeHome(test,current.get()),"Repeated failure returns to launcher");
            report.putString("repeated_failure_fallback","PASS");
            MainActivity third=current.get();
            // The native cold home has no renderer; initialize the retained
            // home renderer before exercising terminal-failure recovery.
            navigate(test,third,"/");
            waitFor(()->ready(test,third,"/")&&nativeHome(test,third),"Retained home renderer");
            terminate(test,third);
            waitFor(()->retryView(test,third)!=null,"Retry view instead of crash loop");
            test.runOnMainSync(()->{
                TextView retry=findRetry(third);
                if(retry==null||!retry.performClick())throw new AssertionError("Retry unavailable");
            });
            waitFor(()->current.get()!=third&&nativeHome(test,current.get()),"Manual retry returns to launcher");
            report.putString("crash_loop_protection_and_retry","PASS");
            test.finish(Activity.RESULT_OK,report);
        }catch(Throwable failure){report.putString("failure",failure.toString());test.finish(Activity.RESULT_CANCELED,report);}
        finally{test.runOnMainSync(()->app.unregisterActivityLifecycleCallbacks(observer));}
    }
    private static WebView web(MainActivity a) {
        if(a==null)return null;
        try{Field f=MainActivity.class.getDeclaredField("web");f.setAccessible(true);return (WebView)f.get(a);}
        catch(Exception e){throw new AssertionError(e);}
    }
    private static boolean ready(Instrumentation t,MainActivity a,String path) {
        AtomicReference<Boolean> ok=new AtomicReference<>(false);
        t.runOnMainSync(()->{
            WebView w=web(a);if(w==null||!a.hasWindowFocus()||w.getUrl()==null||!w.getUrl().equals(MainActivity.ORIGIN+path))return;
            a.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            if("/".equals(path)){ok.set(true);return;}
            w.evaluateJavascript("document.readyState==='complete'&&!!document.querySelector('main')",v->ok.set("true".equals(v)));
        });
        for(int i=0;i<10&&!ok.get();i++)SystemClock.sleep(30);
        return ok.get();
    }
    private static void waitFor(BooleanSupplier condition,String label) {
        long end=SystemClock.elapsedRealtime()+15000;
        while(SystemClock.elapsedRealtime()<end){if(condition.getAsBoolean())return;SystemClock.sleep(100);}
        throw new AssertionError(label);
    }
    private static boolean nativeHome(Instrumentation t,MainActivity a){
        AtomicReference<Boolean> ok=new AtomicReference<>(false);
        t.runOnMainSync(()->{if(a!=null)try{Field f=MainActivity.class.getDeclaredField("nativeHome");f.setAccessible(true);ok.set(f.getBoolean(a));}catch(Exception e){throw new AssertionError(e);}});
        return ok.get();
    }
    private static void navigate(Instrumentation t,MainActivity a,String path) {
        t.runOnMainSync(()->{try{
            java.lang.reflect.Method method=MainActivity.class.getDeclaredMethod("openRoute",String.class);
            method.setAccessible(true);method.invoke(a,path);
        }catch(Exception e){throw new AssertionError(e);}});
    }
    private static void terminate(Instrumentation t,MainActivity a) {
        t.runOnMainSync(()->{WebViewRenderProcess renderer=web(a).getWebViewRenderProcess();if(renderer==null||!renderer.terminate())throw new AssertionError("Renderer termination unavailable");});
    }
    private static TextView findRetry(MainActivity a) {
        android.view.View v=a.findViewById(android.R.id.content);
        if(v instanceof android.view.ViewGroup&&((android.view.ViewGroup)v).getChildCount()==1){
            android.view.View child=((android.view.ViewGroup)v).getChildAt(0);
            if(child instanceof TextView&&child.isClickable())return (TextView)child;
        }
        return null;
    }
    private static TextView retryView(Instrumentation t,MainActivity a) {
        AtomicReference<TextView> result=new AtomicReference<>();
        t.runOnMainSync(()->result.set(findRetry(a)));
        return result.get();
    }
}
