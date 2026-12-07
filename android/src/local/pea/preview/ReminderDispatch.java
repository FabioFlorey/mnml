package local.pea.preview;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.SystemClock;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

/** Bounded reminder receiver dispatch. A broadcast budget is not a Binder
 * deadline: a running call retains its lease and can complete late. */
final class ReminderDispatch {
    private static final long BUDGET_MS=7000, RETRY_MS=60000;
    private static final String RETRY_COUNT="mnml.reminder.retry";
    private static final int MAX_ACTION_RETRIES=3;
    private static final ThreadPoolExecutor worker=new ThreadPoolExecutor(0,1,30,TimeUnit.SECONDS,
        new ArrayBlockingQueue<>(4),r->new Thread(r,"pea-reminder-dispatch"),new ThreadPoolExecutor.AbortPolicy());
    private static final ScheduledThreadPoolExecutor clock=new ScheduledThreadPoolExecutor(1,r->new Thread(r,"pea-reminder-deadline"));
    static {clock.setRemoveOnCancelPolicy(true);clock.setKeepAliveTime(30,TimeUnit.SECONDS);clock.allowCoreThreadTimeOut(true);}
    static volatile int timedOutForTest,completedForTest;

    // Retry identity includes the original event, delivery token and action.
    // Retry extras are not used as PendingIntent identity. A successful
    // reconciliation cancels its own fallback, never the ordinary alarm.
    static PendingIntent retryIntent(Context app,Intent original,int flags){
        Intent retry=new Intent(app,ReminderReceiver.class).setAction(original.getAction());
        boolean control=ReminderReceiver.ACTION.equals(original.getAction());
        if(control){
            String note=original.getStringExtra("note"),block=original.getStringExtra("block"),op=original.getStringExtra("operation");
            long sent=original.getLongExtra("sent",-1);
            if(note==null||block==null||!note.matches("[a-f0-9A-F-]{36}")||!block.matches("[a-f0-9A-F-]{36}")||
                !("snooze".equals(op)||"dismiss".equals(op))||sent<=0)return null;
            retry.setData(Uri.parse("pea-retry:"+note+"/"+block+"/"+sent+"/"+op));
            retry.putExtra("note",note).putExtra("block",block).putExtra("operation",op).putExtra("sent",sent);
        }else retry.setData(Uri.parse("pea-retry:"+original.getAction()));
        int count=original.getIntExtra(RETRY_COUNT,0);
        retry.putExtra(RETRY_COUNT,Math.min(MAX_ACTION_RETRIES,count+1));
        return PendingIntent.getBroadcast(app,2,retry,PendingIntent.FLAG_IMMUTABLE|flags);
    }
    private static void arm(Context app,Intent intent){
        if(ReminderReceiver.ACTION.equals(intent.getAction())&&intent.getIntExtra(RETRY_COUNT,0)>=MAX_ACTION_RETRIES)return;
        PendingIntent retry=retryIntent(app,intent,PendingIntent.FLAG_UPDATE_CURRENT);
        AlarmManager alarms=app.getSystemService(AlarmManager.class);
        if(retry!=null&&alarms!=null)alarms.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP,SystemClock.elapsedRealtime()+RETRY_MS,retry);
    }
    private static void clear(Context app,Intent intent){
        PendingIntent retry=retryIntent(app,intent,PendingIntent.FLAG_NO_CREATE);
        AlarmManager alarms=app.getSystemService(AlarmManager.class);
        if(retry!=null){if(alarms!=null)alarms.cancel(retry);retry.cancel();}
    }
    static void submit(Context app,Intent event,BroadcastReceiver.PendingResult result){
        final long deadline=SystemClock.elapsedRealtime()+BUDGET_MS;
        final AtomicBoolean finished=new AtomicBoolean();
        Runnable finish=()->{if(finished.compareAndSet(false,true))result.finish();};
        // Arm recovery before admitting work: process death or queue overflow
        // does not silently consume an already-delivered alarm/action.
        try{arm(app,event);}catch(RuntimeException failure){AppDiagnostics.warn("Reminder retry unavailable",failure);}
        ScheduledFuture<?> timer=clock.schedule(()->{
            if(finished.compareAndSet(false,true)){timedOutForTest++;result.finish();}
        },Math.max(0,deadline-SystemClock.elapsedRealtime()),TimeUnit.MILLISECONDS);
        try{
            worker.execute(()->{
                try{
                    if(finished.get())return; // retry will deliver queued work
                    boolean control=ReminderReceiver.ACTION.equals(event.getAction()),alarm=ReminderReceiver.ALARM.equals(event.getAction());
                    if(!BuildConfig.RUNTIME_PILOT){
                        if(!control&&!alarm)EmbeddedRuntime.restoreSchedules(app);
                        else {
                            com.chaquo.python.PyObject module=EmbeddedRuntime.prepare(app);
                            if(control)module.callAttr("notification_action",event.getStringExtra("note"),event.getStringExtra("block"),event.getStringExtra("operation"),event.getLongExtra("sent",-1));
                            else module.callAttr("deliver_reminders");
                        }
                    }else for(int attempt=0;;attempt++){
                        if(finished.get())return;
                        try(RuntimeClient client=new RuntimeClient(app)){
                            if(control)client.notificationAction(event.getStringExtra("note"),event.getStringExtra("block"),event.getStringExtra("operation"),event.getLongExtra("sent",-1));
                            else client.alarm(!alarm);
                            break;
                        }catch(RuntimeClient.ConnectionUnavailable|android.os.DeadObjectException unavailable){
                            if(attempt!=0||SystemClock.elapsedRealtime()+4000>=deadline)throw unavailable;
                        }
                    }
                    clear(app,event);
                    AndroidSystem.refreshNativeHomeDeadline(app);
                    completedForTest++;
                }catch(Throwable failure){AppDiagnostics.warn("Reminder dispatch failed",failure);}
                finally{timer.cancel(false);finish.run();}
            });
        }catch(RejectedExecutionException full){
            timer.cancel(false);finish.run();
            AppDiagnostics.warn("Reminder dispatch queue full");
        }
    }
}
