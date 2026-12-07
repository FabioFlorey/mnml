package local.pea.preview;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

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
        ReminderDispatch.submit(app,new Intent(intent),result);
    }
}
