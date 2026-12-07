package local.pea.preview;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.os.*;
import android.service.notification.StatusBarNotification;
import com.chaquo.python.Python;
import java.io.*;
import java.util.UUID;
import org.json.*;
import static local.pea.preview.EmbeddedUpgradeSmoke.*;
import static local.pea.preview.RuntimeSchedulerSmoke.waitFor;

/** Real broadcast and JobScheduler delivery against the embedded synthetic package. */
final class EmbeddedSchedulerSmoke {
    private static com.chaquo.python.PyObject helpers;
    private static com.chaquo.python.PyObject helper(String name){return helpers.callAttr("__getitem__",name);}
    private static void prepareHelpers(){
        com.chaquo.python.PyObject builtins=Python.getInstance().getModule("builtins");
        helpers=builtins.callAttr("dict");
        builtins.callAttr("exec",
            "import threading\nfrom apps.planner import backend as notes\n"+
            "def state(note, block, column):\n"+
            "    assert column in ('snooze','last_sent','next_due')\n"+
            "    with notes.db() as c:\n"+
            "        row=c.execute('SELECT COALESCE('+column+',0) FROM note_reminder_state WHERE note_id=? AND block_id=?',(note,block)).fetchone()\n"+
            "        return int(row[0]) if row else 0\n"+
            "def hold():\n"+
            "    ready=threading.Event(); release=threading.Event()\n"+
            "    def writer():\n"+
            "        with notes.db() as c:\n"+
            "            c.execute('BEGIN IMMEDIATE'); ready.set(); release.wait(25)\n"+
            "    worker=threading.Thread(target=writer,daemon=True); worker.start()\n"+
            "    if not ready.wait(3):\n        release.set(); raise AssertionError('Python writer not acquired')\n"+
            "    return worker,release\n"+
            "def unhold(handle):\n    worker,release=handle; release.set(); worker.join(3); assert not worker.is_alive()\n",helpers);
    }
    private static long state(Context app,String note,String block,String column){
        return helper("state").call(note,block,column).toLong();
    }
    private static StatusBarNotification posted(Context app,String title){
        for(StatusBarNotification n:app.getSystemService(NotificationManager.class).getActiveNotifications())
            if(title.contentEquals(n.getNotification().extras.getCharSequence(Notification.EXTRA_TITLE,"")))return n;
        return null;
    }
    static void run(Instrumentation t){
        Bundle out=new Bundle();Context app=t.getTargetContext();String token=null;
        String note=UUID.randomUUID().toString(),block=UUID.randomUUID().toString(),title="Synthetic acceptance reminder "+note;
        boolean success=false;
        try{
            if(!isolated(app))throw new SecurityException("Isolated verification only");
            AndroidSystem.initialize(app);
            if(Build.VERSION.SDK_INT>=33&&app.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){
                t.getUiAutomation().grantRuntimePermission(app.getPackageName(),Manifest.permission.POST_NOTIFICATIONS);
            }
            if(!AndroidSystem.notificationsAllowed())throw new AssertionError("Synthetic package notification permission unavailable");
            token=start(app);prepareHelpers();
            // Register a real periodic job. A fixture feed is not required;
            // this tests scheduler admission, callback completion and cancellation.
            post(token,"/api/rss/preferences",new JSONObject().put("background",15).put("wifi_only",0).put("charging_only",0));
            android.app.job.JobScheduler jobs=app.getSystemService(android.app.job.JobScheduler.class);
            waitFor(()->jobs.getPendingJob(5201)!=null,"RSS job registration",8000);
            int before=RssJob.completedForTest;
            try(ParcelFileDescriptor fd=t.getUiAutomation().executeShellCommand("cmd jobscheduler run -f "+app.getPackageName()+" 5201");
                InputStream in=new ParcelFileDescriptor.AutoCloseInputStream(fd)){
                byte[] b=new byte[512];while(in.read(b)!=-1){}
            }
            waitFor(()->RssJob.completedForTest>before,"Embedded RSS JobScheduler completion",20000);
            if(RssJob.retryForTest)throw new AssertionError("Unexpected RSS job retry");
            post(token,"/api/rss/preferences",new JSONObject().put("background",0));
            waitFor(()->jobs.getPendingJob(5201)==null,"RSS job cancellation",8000);
            out.putString("embedded_os_rss_job_and_cancel","PASS");

            long due=System.currentTimeMillis()/1000+6;
            JSONObject reminder=new JSONObject().put("type","reminder").put("id",block).put("title",title)
                .put("description","Synthetic test").put("due",due).put("repeat","daily").put("enabled",true);
            post(token,"/api/planner/save",new JSONObject().put("id",note).put("revision",0).put("title",title).put("blocks",new JSONArray().put(reminder)));
            waitFor(()->PendingIntent.getBroadcast(app,1,new Intent(app,ReminderReceiver.class).setAction(ReminderReceiver.ALARM),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_NO_CREATE)!=null,"Alarm registration",8000);
            PendingIntent alarm=PendingIntent.getBroadcast(app,1,new Intent(app,ReminderReceiver.class).setAction(ReminderReceiver.ALARM),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_NO_CREATE);
            if(alarm==null)throw new AssertionError("No registered reminder alarm");
            boolean exact=AndroidSystem.exactAlarmsAllowed();
            if(exact){
                waitFor(()->posted(app,title)!=null&&state(app,note,block,"last_sent")>0,"Real exact AlarmManager delivery",35000);
                out.putString("exact_alarm_delivery","PASS");
            }else{
                // Inexact alarms may be deferred indefinitely during doze.
                // Deliver through the real immutable PendingIntent, not a direct
                // backend invocation; do not claim a timed wakeup was observed.
                while(System.currentTimeMillis()/1000<due)SystemClock.sleep(100);
                alarm.send();
                waitFor(()->posted(app,title)!=null&&state(app,note,block,"last_sent")>0,"OS reminder broadcast",15000);
                out.putString("exact_alarm_delivery","NOT_TESTED_PERMISSION");
            }
            StatusBarNotification n=posted(app,title);
            if(n==null||n.getNotification().actions==null||n.getNotification().actions.length!=2)throw new AssertionError("Reminder notification actions missing");
            long next=state(app,note,block,"next_due");
            if(next<=due||next-due<23*3600||next-due>25*3600)throw new AssertionError("Daily recurrence incorrect");
            out.putString("os_notification_and_daily_recurrence","PASS");
            long sent=state(app,note,block,"last_sent");
            Intent event=new Intent(app,ReminderReceiver.class).setAction(ReminderReceiver.ACTION)
                .putExtra("note",note).putExtra("block",block).putExtra("operation","snooze").putExtra("sent",sent);
            int timed=ReminderDispatch.timedOutForTest;
            // Hold a real writer transaction while a notification action is
            // delivered. The broadcast budget must expire while its fallback
            // is still armed; release the transaction, then verify the commit.
            com.chaquo.python.PyObject held=helper("hold").call();
            try{
                n.getNotification().actions[0].actionIntent.send();
                waitFor(()->ReminderDispatch.retryIntent(app,event,PendingIntent.FLAG_NO_CREATE)!=null,"Broadcast admitted and retry armed",4000);
                waitFor(()->ReminderDispatch.timedOutForTest>timed,"Broadcast deadline",9500);
                if(ReminderDispatch.retryIntent(app,event,PendingIntent.FLAG_NO_CREATE)==null)throw new AssertionError("Missing armed retry");
            }finally{helper("unhold").call(held);}
            waitFor(()->state(app,note,block,"snooze")>=System.currentTimeMillis()/1000+570,"Late committed snooze",18000);
            waitFor(()->ReminderDispatch.retryIntent(app,event,PendingIntent.FLAG_NO_CREATE)==null,"Retry cancellation",12000);
            long once=state(app,note,block,"snooze");
            int completed=ReminderDispatch.completedForTest;
            app.sendBroadcast(event);
            waitFor(()->ReminderDispatch.completedForTest>completed,"Stale notification action",12000);
            if(state(app,note,block,"snooze")!=once)throw new AssertionError("Repeated action modified snooze");
            out.putString("bounded_receiver_late_commit_and_replay","PASS");
            success=true;
        }catch(Throwable failure){out.putString("failure",failure.toString());}
        finally{
            if(token!=null)try{
                post(token,"/api/planner/delete",new JSONObject().put("id",note));
                post(token,"/api/rss/preferences",new JSONObject().put("background",0));
                Python.getInstance().getModule("pea_runtime").callAttr("reschedule");
            }catch(Throwable ignored){}
            // The verification package is disposable; revoking a runtime
            // grant here would kill the instrumentation process.
        }
        t.finish(success?Activity.RESULT_OK:Activity.RESULT_CANCELED,out);
    }
}
