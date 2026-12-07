package local.pea.preview;

import android.app.*;
import android.content.Context;
import android.os.Bundle;
import android.service.notification.StatusBarNotification;
import com.chaquo.python.Python;
import java.io.File;
import org.json.*;
import static local.pea.preview.EmbeddedUpgradeSmoke.*;
import static local.pea.preview.RuntimeSchedulerSmoke.waitFor;

final class ColdReminderSmoke {
    private static final String NOTE="00000000-0000-4000-8000-000000000201";
    private static final String BLOCK="00000000-0000-4000-8000-000000000202";
    private static final String TITLE="Synthetic cold alarm fixture";
    static void run(Instrumentation t,boolean seed){
        Context app=t.getTargetContext();Bundle out=new Bundle();
        try{
            if(!isolated(app))throw new SecurityException("Isolated verification only");
            AndroidSystem.initialize(app);
            if(!AndroidSystem.notificationsAllowed()||!AndroidSystem.exactAlarmsAllowed())
                throw new AssertionError("Cold alarm requires isolated notification and exact-alarm test grants");
            if(seed){
                String token=start(app);
                long due=System.currentTimeMillis()/1000+22;
                JSONObject reminder=new JSONObject().put("type","reminder").put("id",BLOCK).put("title",TITLE)
                    .put("due",due).put("repeat","daily").put("enabled",true);
                post(token,"/api/planner/save",new JSONObject().put("id",NOTE).put("revision",0).put("title",TITLE).put("blocks",new JSONArray().put(reminder)));
                Python.getInstance().getModule("pea_runtime").callAttr("reschedule");
                out.putString("cold_reminder_fixture_seeded","PASS");
            }else{
                if(Python.isStarted())throw new AssertionError("Interpreter already started before cold restoration");
                File data=new File(app.getFilesDir(),"pea-data");
                long now=System.currentTimeMillis()/1000;
                NativeSchedule.Plan plan=NativeSchedule.plan(data,true,now);
                if(plan.requiresRuntime||plan.reminder<=now)throw new AssertionError("Expected future native schedule; requiresRuntime="+plan.requiresRuntime+", secondsUntilDue="+(plan.reminder-now));
                if(!NativeSchedule.restore(app)||Python.isStarted())throw new AssertionError("Native cold schedule started Python");
                out.putString("cold_native_schedule_without_python","PASS");
                waitFor(()->{
                    if(!Python.isStarted())return false;
                    for(StatusBarNotification n:app.getSystemService(NotificationManager.class).getActiveNotifications())
                        if(TITLE.contentEquals(n.getNotification().extras.getCharSequence(Notification.EXTRA_TITLE,"")))return true;
                    return false;
                },"Cold alarm delivery",45000);
                String token=start(app);
                JSONObject saved=post(token,"/api/planner/get",new JSONObject().put("id",NOTE));
                if(!TITLE.equals(saved.getString("title")))throw new AssertionError("Committed note lost");
                out.putString("cold_os_alarm_started_python","PASS");
                post(token,"/api/planner/delete",new JSONObject().put("id",NOTE));
                Python.getInstance().getModule("pea_runtime").callAttr("reschedule");
            }
            t.finish(Activity.RESULT_OK,out);
        }catch(Throwable failure){out.putString("failure",failure.toString());t.finish(Activity.RESULT_CANCELED,out);}
    }
}
