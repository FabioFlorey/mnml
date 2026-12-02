package local.pea.preview;

import android.app.*;
import android.content.Intent;
import android.os.*;
import android.view.WindowManager;
import java.io.*;
import java.util.*;
import static local.pea.preview.NativeLauncherSmoke.*;

/** Identical instrumented workload for retained pilot APKs. Keeps only
 * its own window awake; does not change global device settings. */
final class ForegroundProfile {
    private static String shell(Instrumentation t,String command)throws IOException{
        try(ParcelFileDescriptor fd=t.getUiAutomation().executeShellCommand(command);
            InputStream in=new ParcelFileDescriptor.AutoCloseInputStream(fd)){
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            byte[] buf=new byte[4096];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);
            return out.toString("UTF-8");
        }
    }
    private static long sample(Instrumentation t,Bundle report,String step)throws Exception{
        String pkg=t.getTargetContext().getPackageName();long app=0,runtime=0,renderer=0,other=0;
        for(String line:shell(t,"ps -A -o PID,NAME").split("\n")){
            String[] parts=line.trim().split("\\s+",2);
            if(parts.length!=2||!parts[0].matches("[0-9]+"))continue;
            String name=parts[1];
            if(!(name.equals(pkg)||name.startsWith(pkg+":")))continue;
            long pss=RuntimeSchedulerSmoke.pss(t,Integer.parseInt(parts[0]));
            if(name.equals(pkg))app+=pss;
            else if(name.equals(pkg+":runtime"))runtime+=pss;
            else if(name.contains("sandboxed_process"))renderer+=pss;
            else other+=pss;
        }
        if(app==0)throw new AssertionError("Native process not sampled");
        long total=app+runtime+renderer+other;
        Bundle row=new Bundle();row.putString("step",step);row.putLong("app_kib",app);
        row.putLong("runtime_kib",runtime);row.putLong("renderer_kib",renderer);row.putLong("other_kib",other);
        row.putLong("total_kib",total);t.sendStatus(1,row);report.putLong(step+"_kib",total);
        if(step.startsWith("idle")&&runtime!=0&&step.compareTo("idle_30")>=0)
            throw new AssertionError("Runtime did not retire at "+step);
        return total;
    }
    static void run(Instrumentation t){
        Bundle report=new Bundle();MainActivity a=null;
        if(!t.getTargetContext().getPackageName().endsWith(".runtimepilot")){
            report.putString("failure","Not isolated pilot");t.finish(Activity.RESULT_CANCELED,report);return;
        }
        try{
            Intent i=new Intent(Intent.ACTION_MAIN).setClassName(t.getTargetContext().getPackageName(),"local.pea.preview.MainActivity").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            a=(MainActivity)t.startActivitySync(i);final MainActivity activity=a;
            t.runOnMainSync(()->activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON));
            awaitLong(()->home(t,activity),"Initial launcher",20000);
            SystemClock.sleep(1200);
            if(read(t,()->web(activity)!=null))throw new AssertionError("Expected cold WebView");
            sample(t,report,"cold");
            int[] indices={0,1,4,5,6,7};String[] names={"device","tools","media","codes","nfc","games"};
            long peak=0,returned=0;
            for(int j=0;j<indices.length;j++){
                int k=indices[j];
                click(t,activity,NativeLauncher.EN[k],NativeLauncher.IT[k]);
                awaitLong(()->ready(t,activity,NativeLauncher.ROUTES[k]),"Route "+names[j],20000);
                SystemClock.sleep(j==0?3000:1000);
                peak=Math.max(peak,sample(t,report,names[j]));
                backHome(t,activity);returned=SystemClock.elapsedRealtime();
            }
            SystemClock.sleep(2000);sample(t,report,"warm");
            report.putLong("peak_kib",peak);
            for(int seconds:new int[]{23,30,60}){
                SystemClock.sleep(Math.max(0,returned+1000L*seconds-SystemClock.elapsedRealtime()));
                if(!home(t,activity)||!read(t,()->activity.hasWindowFocus()))throw new AssertionError("Lost foreground");
                sample(t,report,"idle_"+seconds);
            }
            click(t,activity,NativeLauncher.EN[0],NativeLauncher.IT[0]);
            awaitLong(()->ready(t,activity,"/monitor/")&&"true".equals(js(t,activity,"document.querySelector('#state').dataset.live==='true'")),"Authenticated Device reopening",25000);
            sample(t,report,"reopened");backHome(t,activity);
            report.putString("foreground_profile","PASS");
            t.finish(Activity.RESULT_OK,report);
        }catch(Throwable failure){report.putString("failure",failure.toString());t.finish(Activity.RESULT_CANCELED,report);}
        finally{if(a!=null){final MainActivity activity=a;t.runOnMainSync(()->activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON));}}
    }
}
