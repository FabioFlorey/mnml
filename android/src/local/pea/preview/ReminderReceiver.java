package local.pea.preview;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import com.chaquo.python.PyObject;

/** Explicit private reminder alarms and immutable notification actions. */
public final class ReminderReceiver extends BroadcastReceiver {
    static final String ALARM="local.pea.preview.REMINDER_ALARM",ACTION="local.pea.preview.REMINDER_ACTION";
    @Override public void onReceive(Context context,Intent intent) {
        String action=intent.getAction();
        boolean alarm=ALARM.equals(action),control=ACTION.equals(action);
        if(!alarm&&!control&&!Intent.ACTION_BOOT_COMPLETED.equals(action)&&
           !Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)&&!Intent.ACTION_TIME_CHANGED.equals(action)&&
           !android.app.AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED.equals(action))return;
        AndroidSystem.initialize(context);
        if(alarm||Intent.ACTION_TIME_CHANGED.equals(action))AndroidSystem.alarmFired();
        PendingResult result=goAsync();
        Context app=context.getApplicationContext();
        if(BuildConfig.RUNTIME_PILOT){ReminderDispatch.submit(app,new Intent(intent),result);return;}
        new Thread(()->{
            try{
                if(!alarm&&!control){EmbeddedRuntime.restoreSchedules(app);return;}
                PyObject module=EmbeddedRuntime.prepare(app);
                if(control)module.callAttr("notification_action",intent.getStringExtra("note"),intent.getStringExtra("block"),intent.getStringExtra("operation"),intent.getLongExtra("sent",-1));
                else module.callAttr("deliver_reminders");
            }catch(Throwable e){AppDiagnostics.warn("Reminder task failed",e);}
            finally{result.finish();}
        },"pea-reminder-event").start();
    }
}
