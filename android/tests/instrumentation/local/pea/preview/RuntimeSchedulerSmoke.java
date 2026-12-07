package local.pea.preview;

import android.app.*;
import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import android.os.*;
import android.service.notification.StatusBarNotification;
import com.chaquo.python.Python;
import java.io.*;
import java.util.UUID;
import org.json.*;

/** Real OS deliveries, isolated pilot package and synthetic databases only. */
final class RuntimeSchedulerSmoke {
    static void waitFor(java.util.function.BooleanSupplier check,String label,long ms)throws Exception{
        long until=SystemClock.elapsedRealtime()+ms;
        while(SystemClock.elapsedRealtime()<until){
            if(check.getAsBoolean())return;
            SystemClock.sleep(100);
        }
        throw new AssertionError(label);
    }
    static boolean runtimePresent(Context app){
        ActivityManager m=app.getSystemService(ActivityManager.class);
        java.util.List<ActivityManager.RunningAppProcessInfo> processes=m.getRunningAppProcesses();
        if(processes!=null)for(ActivityManager.RunningAppProcessInfo p:processes)
            if(p.processName.equals(app.getPackageName()+":runtime"))return true;
        return false;
    }
    static void retire(Context app)throws Exception{
        waitFor(()->!runtimePresent(app),"Runtime did not retire",10000);
    }
    static long pss(Instrumentation test,int pid)throws Exception{
        try(ParcelFileDescriptor fd=test.getUiAutomation().executeShellCommand("dumpsys meminfo "+pid);
            BufferedReader reader=new BufferedReader(new InputStreamReader(new ParcelFileDescriptor.AutoCloseInputStream(fd)))){
            String line;while((line=reader.readLine())!=null){
                java.util.regex.Matcher m=java.util.regex.Pattern.compile("TOTAL PSS:\\s*(\\d+)").matcher(line);
                if(m.find())return Long.parseLong(m.group(1));
            }
        }
        throw new AssertionError("Missing PSS for isolated process");
    }
    private static StatusBarNotification notification(Context app,String title){
        for(StatusBarNotification n:app.getSystemService(NotificationManager.class).getActiveNotifications())
            if(title.contentEquals(n.getNotification().extras.getCharSequence(Notification.EXTRA_TITLE,"")))return n;
        return null;
    }
    private static long state(Context app,String note,String block,String column){
        if(!"snooze".equals(column)&&!"last_sent".equals(column))throw new IllegalArgumentException("Invalid fixture column");
        File path=new File(app.getFilesDir(),"pea-data/notes.sqlite3");
        try(SQLiteDatabase db=SQLiteDatabase.openDatabase(path.getPath(),null,SQLiteDatabase.OPEN_READONLY|SQLiteDatabase.NO_LOCALIZED_COLLATORS);
            Cursor c=db.rawQuery("SELECT COALESCE("+column+",0) FROM note_reminder_state WHERE note_id=? AND block_id=?",new String[]{note,block})){
            return c.moveToFirst()?c.getLong(0):0;
        }catch(RuntimeException e){return 0;}
    }
    static void run(Instrumentation test){
        Bundle result=new Bundle();
        Context app=test.getTargetContext();
        if(!BuildConfig.RUNTIME_RETIRE||!app.getPackageName().endsWith(".runtimepilot")){
            result.putString("failure","Not isolated retirement pilot");test.finish(Activity.RESULT_CANCELED,result);return;
        }
        try{
            AndroidSystem.initialize(app);
            if(!AndroidSystem.notificationsAllowed()||!AndroidSystem.exactAlarmsAllowed())throw new AssertionError("Pilot notification/exact alarm permission required");
            String id=UUID.randomUUID().toString(),block=UUID.randomUUID().toString(),title="Synthetic retirement reminder "+id;
            // A cold runtime handles a real JobScheduler invocation without
            // creating a WebView or starting Python in the native process.
            try(RuntimeClient client=new RuntimeClient(app)){
                String token=client.start(false,false);
                if(RuntimePilotSmoke.request("POST","/api/rss/preferences",new JSONObject().put("background",15).put("wifi_only",0).put("charging_only",0),token,null).code!=200)
                    throw new AssertionError("Periodic RSS registration");
                result.putLong("headless_native_active_pss_kib",pss(test,android.os.Process.myPid()));
                result.putLong("headless_runtime_active_pss_kib",pss(test,client.pidForTest()));
            }
            retire(app);
            result.putLong("headless_native_retired_pss_kib",pss(test,android.os.Process.myPid()));
            int before=RssJob.completedForTest;
            try(ParcelFileDescriptor fd=test.getUiAutomation().executeShellCommand("cmd jobscheduler run -f "+app.getPackageName()+" 5201");
                InputStream in=new ParcelFileDescriptor.AutoCloseInputStream(fd)){
                byte[] response=new byte[512];while(in.read(response)!=-1){}
            }
            waitFor(()->RssJob.completedForTest>before,"Real JobScheduler completion",20000);
            if(RssJob.retryForTest)throw new AssertionError("RSS job requested unexpected retry");
            retire(app);
            result.putString("native_job_scheduler_cold_runtime_and_retirement","PASS");

            // Exercise the actual reverse Binder cancellation callback and
            // verify retirement defers while an admitted HTTP socket is open.
            try(RuntimeClient heldClient=new RuntimeClient(app)){
                heldClient.start(false,false);
                RssJob.Run cancelled=new RssJob.Run();cancelled.cancel();
                if(!heldClient.refresh(cancelled))throw new AssertionError("Cancelled Binder job accepted");
                try(java.net.Socket held=new java.net.Socket("127.0.0.1",BuildConfig.RUNTIME_PORT)){
                held.getOutputStream().write(("GET / HTTP/1.0\r\nHost: 127.0.0.1:"+BuildConfig.RUNTIME_PORT+"\r\n").getBytes(java.nio.charset.StandardCharsets.US_ASCII));
                held.getOutputStream().flush();
                SystemClock.sleep(300);
                    heldClient.close();
                    SystemClock.sleep(2300);
                    if(!runtimePresent(app))throw new AssertionError("Retired with admitted HTTP request");
                }
            }
            retire(app);
            result.putString("cancelled_job_and_unbound_http_guard","PASS");

            long due=System.currentTimeMillis()/1000+12;
            JSONObject reminder=new JSONObject().put("type","reminder").put("id",block).put("title",title)
                .put("description","Synthetic alarm fixture").put("due",due).put("repeat","once").put("enabled",true);
            JSONObject note=new JSONObject().put("id",id).put("revision",0).put("title",title).put("blocks",new JSONArray().put(reminder));
            try(RuntimeClient client=new RuntimeClient(app)){
                String token=client.start(false,false);
                if(RuntimePilotSmoke.request("POST","/api/planner/save",note,token,null).code!=200)throw new AssertionError("Reminder save");
            }
            retire(app);
            waitFor(()->notification(app,title)!=null,"Real AlarmManager delivery",30000);
            StatusBarNotification posted=notification(app,title);
            if(posted==null||posted.getNotification().actions==null||posted.getNotification().actions.length!=2)throw new AssertionError("Notification actions");
            retire(app);
            result.putString("alarm_delivery_after_runtime_retirement","PASS");

            AndroidSystem.nativeHomeTimer(true);AndroidSystem.setActive(true);
            try{
                long sent=state(app,id,block,"last_sent");
                if(sent<=0)throw new AssertionError("Missing delivery token");
                android.content.Intent event=new android.content.Intent(app,ReminderReceiver.class).setAction(ReminderReceiver.ACTION)
                    .putExtra("note",id).putExtra("block",block).putExtra("operation","snooze").putExtra("sent",sent);
                int timedOut=ReminderDispatch.timedOutForTest;
                // Hold a real writer transaction in this synthetic database.
                // The receiver must finish before the backend can commit,
                // without retiring an admitted Binder operation.
                File path=new File(app.getFilesDir(),"pea-data/notes.sqlite3");
                try(SQLiteDatabase db=SQLiteDatabase.openDatabase(path.getPath(),null,SQLiteDatabase.OPEN_READWRITE|SQLiteDatabase.NO_LOCALIZED_COLLATORS|SQLiteDatabase.ENABLE_WRITE_AHEAD_LOGGING)){
                    db.beginTransactionNonExclusive();
                    try{
                        long start=SystemClock.elapsedRealtime();
                        posted.getNotification().actions[0].actionIntent.send();
                        waitFor(()->ReminderDispatch.timedOutForTest>timedOut,"Broadcast deadline did not fire",9500);
                        if(SystemClock.elapsedRealtime()-start>=9500)throw new AssertionError("Broadcast deadline late");
                        if(!runtimePresent(app))throw new AssertionError("Backend retired during blocked action");
                        if(ReminderDispatch.retryIntent(app,event,PendingIntent.FLAG_NO_CREATE)==null)throw new AssertionError("Missing fallback retry");
                    }finally{db.endTransaction();}
                }
                waitFor(()->state(app,id,block,"snooze")>=System.currentTimeMillis()/1000+570,"Late snooze action did not commit",15000);
                waitFor(()->ReminderDispatch.retryIntent(app,event,PendingIntent.FLAG_NO_CREATE)==null,"Successful action retry not cleared",10000);
                waitFor(()->AndroidSystem.foregroundDeadlineForTest()>System.currentTimeMillis()/1000+570,"Native home deadline did not rearm",10000);
                long once=state(app,id,block,"snooze");
                // Replay the old immutable delivery token. It must not extend
                // snooze or overwrite a newer committed occurrence.
                int completed=ReminderDispatch.completedForTest;
                app.sendBroadcast(event);
                waitFor(()->ReminderDispatch.completedForTest>completed,"Stale action did not complete",15000);
                if(state(app,id,block,"snooze")!=once)throw new AssertionError("Duplicate snooze changed state");
                result.putString("bounded_receiver_and_late_action_commit","PASS");
                result.putString("stale_action_reconciliation","PASS");
            }finally{AndroidSystem.nativeHomeTimer(false);AndroidSystem.setActive(false);}
            retire(app);
            result.putString("native_home_deadline_rearm","PASS");
            result.putString("notification_action_cold_runtime_and_retirement","PASS");

            // Exercise a real synchronous Binder call whose caller deadline
            // expires while SQLite is blocked. Both scheduler slots remain
            // occupied; an unrelated control call must still work.
            String timeoutId=UUID.randomUUID().toString(),timeoutBlock=UUID.randomUUID().toString();
            String timeoutTitle="Synthetic Binder deadline "+timeoutId;
            JSONObject timeoutNote=new JSONObject().put("id",timeoutId).put("revision",0).put("title",timeoutTitle)
                .put("blocks",new JSONArray().put(new JSONObject().put("type","reminder").put("id",timeoutBlock)
                    .put("title",timeoutTitle).put("description","Synthetic contention fixture")
                    .put("due",System.currentTimeMillis()/1000-1).put("repeat","once").put("enabled",true)));
            try(RuntimeClient client=new RuntimeClient(app)){
                String token=client.start(false,false);
                int activePid=client.pidForTest();
                if(RuntimePilotSmoke.request("POST","/api/planner/save",timeoutNote,token,null).code!=200)
                    throw new AssertionError("Deadline fixture save");
                waitFor(()->notification(app,timeoutTitle)!=null&&state(app,timeoutId,timeoutBlock,"last_sent")>0,"Deadline fixture delivery",12000);
                long sent=state(app,timeoutId,timeoutBlock,"last_sent");
                File path=new File(app.getFilesDir(),"pea-data/notes.sqlite3");
                try(SQLiteDatabase db=SQLiteDatabase.openDatabase(path.getPath(),null,SQLiteDatabase.OPEN_READWRITE|SQLiteDatabase.NO_LOCALIZED_COLLATORS|SQLiteDatabase.ENABLE_WRITE_AHEAD_LOGGING)){
                    db.beginTransactionNonExclusive();
                    try{
                        for(int i=0;i<2;i++){
                            long started=SystemClock.elapsedRealtime();
                            try{client.notificationAction(timeoutId,timeoutBlock,"snooze",sent,900);throw new AssertionError("Blocked Binder call did not time out");}
                            catch(RuntimeClient.DeadlineExceeded expected){
                                if(SystemClock.elapsedRealtime()-started>2200)throw new AssertionError("Binder caller deadline exceeded");
                            }
                        }
                        try{client.notificationAction(timeoutId,timeoutBlock,"snooze",sent,900);throw new AssertionError("Full scheduler lane admitted another operation");}
                        catch(RuntimeClient.ConnectionUnavailable expected){}
                        if(client.pidForTest()!=activePid)throw new AssertionError("Scheduler contention starved control lane");
                        client.close();
                        SystemClock.sleep(2100);
                        if(!runtimePresent(app))throw new AssertionError("Timed-out Binder operation lost runtime ownership");
                        java.lang.reflect.Field bound=RuntimeClient.class.getDeclaredField("bound");bound.setAccessible(true);
                        synchronized(client){if(!bound.getBoolean(client))throw new AssertionError("Timed-out IPC lost its OS binding");}
                    }finally{db.endTransaction();}
                }
                waitFor(()->state(app,timeoutId,timeoutBlock,"snooze")>System.currentTimeMillis()/1000+570,"Timed-out action did not finish safely",15000);
            }
            retire(app);
            result.putString("binder_caller_deadline_capacity_and_late_commit","PASS");

            // Repeated bindings straddle the delayed retirement window.
            for(int i=0;i<5;i++){
                try(RuntimeClient client=new RuntimeClient(app)){
                    String token=client.start(false,false);
                    if(RuntimePilotSmoke.request("GET","/api/device/status",null,token,null).code!=200)throw new AssertionError("Rebind health");
                }
                SystemClock.sleep(i%2==0?100:1800);
            }
            retire(app);
            try(RuntimeClient client=new RuntimeClient(app)){
                String token=client.start(false,false);
                if(RuntimePilotSmoke.request("POST","/api/planner/delete",new JSONObject().put("id",id),token,null).code!=200||
                    RuntimePilotSmoke.request("POST","/api/planner/delete",new JSONObject().put("id",timeoutId),token,null).code!=200||
                    RuntimePilotSmoke.request("POST","/api/rss/preferences",new JSONObject().put("background",0),token,null).code!=200)
                    throw new AssertionError("Fixture cleanup");
            }
            retire(app);
            result.putString("repeated_rebind_and_retirement","PASS");
            if(Python.isStarted())throw new AssertionError("Python started in native process");
            result.putString("native_process_python_not_started","PASS");
            test.finish(Activity.RESULT_OK,result);
        }catch(Throwable failure){result.putString("failure",failure.toString());test.finish(Activity.RESULT_CANCELED,result);}
    }
}
