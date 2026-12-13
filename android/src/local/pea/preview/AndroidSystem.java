package local.pea.preview;

import android.Manifest;
import android.app.*;
import android.content.*;
import android.content.pm.PackageManager;
import android.net.*;
import android.os.*;
import org.json.*;
import java.util.concurrent.TimeUnit;
import java.util.regex.*;
import java.net.*;
import java.io.*;

public final class AndroidSystem {
    // Process-lifetime Application only; no Activity or service retained.
    private static Application app;
    private static boolean active;
    // Published only by the active native Planner gate. Never exposed to JavaScript.
    static volatile String plannerAccess = "[]";
    /** Snapshot random grant identifiers for a local backend transaction. */
    public static String plannerGrants() { return plannerAccess; }
    private static volatile long notesEpoch;
    private static long notesGeneration;
    static synchronized void setNotesRecording(boolean value){notesEpoch=value?++notesGeneration:0;}
    public static long notesRecordingEpoch(){return notesEpoch;}
    private static final Handler foreground = new Handler(Looper.getMainLooper());
    private static final Runnable foregroundReminder = () ->
        app.sendBroadcast(new Intent(app, ReminderReceiver.class).setAction(ReminderReceiver.ALARM));

    static synchronized void setActive(boolean value) {
        active = value;
        updateForegroundReminder(alarmAt);
    }

    private static long foregroundDeadlineForTest;
    static synchronized long foregroundDeadlineForTest(){return foregroundDeadlineForTest;}
    private static void updateForegroundReminder(long seconds) {
        foregroundDeadlineForTest=active&&seconds>0?seconds:0;
        foreground.removeCallbacks(foregroundReminder);
        if (active && seconds > 0) {
            long delay = Math.max(1000L, seconds * 1000L - System.currentTimeMillis());
            foreground.postDelayed(foregroundReminder, delay);
        }
    }
    // A native-home fallback does not change the system AlarmManager
    // registration or alarmAt cache, which belongs to the backend process.
    private static boolean nativeHomeTimer;
    static synchronized void nativeHomeTimer(boolean enabled){
        nativeHomeTimer=enabled;
        if(!enabled)updateForegroundReminder(0);
    }
    static synchronized void foregroundDeadline(long seconds){if(nativeHomeTimer)updateForegroundReminder(seconds);}
    static void refreshNativeHomeDeadline(Context context){
        synchronized(AndroidSystem.class){if(!nativeHomeTimer)return;}
        NativeSchedule.Plan plan=NativeSchedule.plan(new File(context.getFilesDir(),"pea-data"),notificationsAllowed(),System.currentTimeMillis()/1000);
        foreground.post(()->foregroundDeadline(plan.reminder));
    }
    static void initialize(Context context) { app=(Application)context.getApplicationContext(); }
    public static String renderRssWebsite(String url,com.chaquo.python.PyObject resource){return RssWebsiteRenderer.render(app,url,resource);}
    /** Decode publisher WebP/AVIF on Android, where the packaged Pillow
     * has no WebP codec. Header bounds are enforced before allocation. */
    public static String rssThumbnail(String encoded,boolean icon){
        if(encoded==null||encoded.length()>2800000)return "";
        android.graphics.Bitmap bitmap=null;
        try{
            byte[] raw=android.util.Base64.decode(encoded,android.util.Base64.DEFAULT);
            if(raw.length==0||raw.length>2*1024*1024)return "";
            bitmap=android.graphics.ImageDecoder.decodeBitmap(
                android.graphics.ImageDecoder.createSource(java.nio.ByteBuffer.wrap(raw)),
                (decoder,info,source)->{
                    int w=info.getSize().getWidth(),h=info.getSize().getHeight();
                    if(w<=2||h<=2||(long)w*h>25000000L)throw new IllegalArgumentException("Image rejected");
                    double scale=Math.min(1.0,Math.min((icon?48.0:960.0)/w,(icon?48.0:720.0)/h));
                    decoder.setTargetSize(Math.max(1,(int)Math.round(w*scale)),Math.max(1,(int)Math.round(h*scale)));
                    decoder.setAllocator(android.graphics.ImageDecoder.ALLOCATOR_SOFTWARE);
                    decoder.setMemorySizePolicy(android.graphics.ImageDecoder.MEMORY_POLICY_LOW_RAM);
                });
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            if(!bitmap.compress(bitmap.hasAlpha()?android.graphics.Bitmap.CompressFormat.PNG:android.graphics.Bitmap.CompressFormat.JPEG,82,out))return "";
            if(out.size()>4*1024*1024)return "";
            return android.util.Base64.encodeToString(out.toByteArray(),android.util.Base64.NO_WRAP);
        }catch(IOException|RuntimeException e){return "";}
        finally{if(bitmap!=null)bitmap.recycle();}
    }
    public static boolean restoreNativeSchedules(){
        return NativeSchedule.restore(app);
    }
    private static JSONObject put(JSONObject o,String key,Object value) {
        try {o.put(key,value==null?JSONObject.NULL:value);} catch(JSONException ignored){}
        return o;
    }
    public static String systemJson(){
        JSONObject o=new JSONObject();
        put(o,"model",Build.MODEL);put(o,"manufacturer",Build.MANUFACTURER);
        put(o,"device",Build.DEVICE);put(o,"android",Build.VERSION.RELEASE);
        put(o,"sdk",Build.VERSION.SDK_INT);put(o,"build",Build.ID);
        put(o,"securityPatch",Build.VERSION.SECURITY_PATCH);
        put(o,"architecture",Build.SUPPORTED_ABIS[0]);
        put(o,"soc",Build.VERSION.SDK_INT>=31?Build.SOC_MODEL:null);
        put(o,"kernel",System.getProperty("os.version"));
        put(o,"cpuCount",Runtime.getRuntime().availableProcessors());
        return o.toString();
    }
    public static String deviceSnapshotJson(){
        try{return NativeDeviceData.snapshot(app).toString();}
        catch(JSONException|RuntimeException e){return "null";}
    }
    public static String memoryJson(){
        ActivityManager m=app.getSystemService(ActivityManager.class);
        if(m==null)return "null";
        ActivityManager.MemoryInfo info=new ActivityManager.MemoryInfo();m.getMemoryInfo(info);
        JSONObject o=new JSONObject();put(o,"total",info.totalMem);put(o,"available",info.availMem);return o.toString();
    }
    public static String batteryJson(){
        Intent i=app.registerReceiver(null,new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if(i==null)return "null";
        JSONObject o=new JSONObject();
        int level=i.getIntExtra(BatteryManager.EXTRA_LEVEL,-1),scale=i.getIntExtra(BatteryManager.EXTRA_SCALE,0);
        if(level>=0&&scale>0)put(o,"percentage",100.0*level/scale);
        int temp=i.getIntExtra(BatteryManager.EXTRA_TEMPERATURE,Integer.MIN_VALUE);
        if(temp!=Integer.MIN_VALUE)put(o,"temperature",temp/10.0);
        put(o,"voltage",i.getIntExtra(BatteryManager.EXTRA_VOLTAGE,0));
        int status=i.getIntExtra(BatteryManager.EXTRA_STATUS,0);
        put(o,"status",status==2?"CHARGING":status==3?"DISCHARGING":status==4?"NOT_CHARGING":status==5?"FULL":"UNKNOWN");
        int plug=i.getIntExtra(BatteryManager.EXTRA_PLUGGED,0);
        put(o,"plugged",plug==1?"PLUGGED_AC":plug==2?"PLUGGED_USB":plug==4?"PLUGGED_WIRELESS":plug==8?"PLUGGED_DOCK":"UNPLUGGED");
        int health=i.getIntExtra(BatteryManager.EXTRA_HEALTH,0);
        put(o,"health",health==2?"GOOD":health==3?"OVERHEAT":health==4?"DEAD":health==5?"OVER_VOLTAGE":health==7?"COLD":"UNKNOWN");
        put(o,"technology",i.getStringExtra(BatteryManager.EXTRA_TECHNOLOGY));
        BatteryManager bm=app.getSystemService(BatteryManager.class);
        if(bm!=null){
            for(int id:new int[]{BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER,BatteryManager.BATTERY_PROPERTY_CURRENT_NOW,BatteryManager.BATTERY_PROPERTY_CURRENT_AVERAGE}){
                int v=bm.getIntProperty(id);
                if(v!=Integer.MIN_VALUE)put(o,id==1?"charge_counter":id==2?"current":"current_average",v);
            }
        }
        return o.toString();
    }
    public static String networkJson(){
        JSONObject o=new JSONObject();
        try{
            ConnectivityManager cm=app.getSystemService(ConnectivityManager.class);
            Network n=cm==null?null:cm.getActiveNetwork();
            if(n==null){put(o,"transport","No route");return o.toString();}
            NetworkCapabilities c=cm.getNetworkCapabilities(n);
            put(o,"transport",c==null?"Unknown":c.hasTransport(NetworkCapabilities.TRANSPORT_VPN)?"VPN":c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)?"Wi-Fi":c.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR)?"Mobile data":c.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)?"Ethernet":"Unknown");
            LinkProperties l=cm.getLinkProperties(n);
            if(l!=null){
                put(o,"interface",l.getInterfaceName());
                for(LinkAddress a:l.getLinkAddresses()){
                    InetAddress ip=a.getAddress();
                    if(ip.isLoopbackAddress()||ip.isLinkLocalAddress()||ip.isAnyLocalAddress())continue;
                    String key=ip instanceof Inet4Address?"ipv4":"ipv6";
                    if(!o.has(key))put(o,key,ip.getHostAddress());
                }
            }
        }catch(RuntimeException ignored){put(o,"transport","Unknown");}
        return o.toString();
    }
    public static long uptimeSeconds(){return SystemClock.elapsedRealtime()/1000;}
    public static String pingJson(){
        JSONObject o=new JSONObject();put(o,"target","1.1.1.1");
        put(o,"state","error");put(o,"rttMs",null);
        put(o,"timestamp",java.time.Instant.now().toString());
        try{put(o,"connection",new JSONObject(networkJson()));}catch(JSONException ignored){}
        java.lang.Process p=null;
        try{
            p=new ProcessBuilder("/system/bin/ping","-n","-c","1","-W","2","1.1.1.1").redirectErrorStream(true).start();
            if(p.waitFor(4,TimeUnit.SECONDS)){
                ByteArrayOutputStream b=new ByteArrayOutputStream();
                try(InputStream in=p.getInputStream()){byte[] buf=new byte[1024];int n;while(b.size()<4096&&(n=in.read(buf))>0)b.write(buf,0,n);}
                String text=b.toString("UTF-8");
                Matcher m=Pattern.compile("time[=<]([0-9.]+)\\s*ms").matcher(text);
                if(p.exitValue()==0&&m.find()){put(o,"state","reply");put(o,"rttMs",Double.parseDouble(m.group(1)));}
                else if(p.exitValue()==1&&text.contains("0 received"))put(o,"state","timeout");
            }else put(o,"state","timeout");
        }catch(Exception ignored){}finally{if(p!=null)p.destroyForcibly();}
        return o.toString();
    }
    public static boolean notificationsAllowed(){
        NotificationManager n=app.getSystemService(NotificationManager.class);
        if(n==null||!n.areNotificationsEnabled()||(Build.VERSION.SDK_INT>=33&&app.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED))return false;
        NotificationChannel channel=n.getNotificationChannel("pea-reminders");return channel==null||channel.getImportance()!=NotificationManager.IMPORTANCE_NONE;
    }
    private static long alarmAt=-1;
    private static boolean alarmExact;
    public static boolean exactAlarmsAllowed(){
        AlarmManager a=app.getSystemService(AlarmManager.class);
        return a!=null&&(Build.VERSION.SDK_INT<31||a.canScheduleExactAlarms());
    }
    static synchronized void alarmFired(){
        alarmAt = -1;
        foregroundDeadlineForTest=0;
        foreground.removeCallbacks(foregroundReminder);
    }
    public static synchronized void scheduleReminder(long seconds){
        AlarmManager a=app.getSystemService(AlarmManager.class);if(a==null)return;
        if(seconds<=0 && alarmAt==0)return;
        boolean exact=exactAlarmsAllowed();
        if(seconds>0 && alarmAt==seconds && alarmExact==exact)return;
        updateForegroundReminder(seconds);
        PendingIntent p=PendingIntent.getBroadcast(app,1,new Intent(app,ReminderReceiver.class).setAction(ReminderReceiver.ALARM),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        if(seconds<=0){a.cancel(p);alarmAt=0;return;}
        long at=Math.max(System.currentTimeMillis()+1000,seconds*1000);
        try{
            if(exact)a.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,p);
            else a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,p);
        }catch(SecurityException e){exact=false;a.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP,at,p);}
        alarmAt=seconds;alarmExact=exact;
    }
    public static synchronized void scheduleRss(int minutes,boolean wifi,boolean charging){
        android.app.job.JobScheduler s=app.getSystemService(android.app.job.JobScheduler.class);if(s==null)return;
        final int id=5201;
        if(minutes<=0){s.cancel(id);return;}
        long interval=Math.max(15L,minutes)*60000;
        android.app.job.JobInfo next=new android.app.job.JobInfo.Builder(id,new ComponentName(app,RssJob.class))
            .setPeriodic(interval).setPersisted(true)
            .setRequiredNetworkType(wifi?android.app.job.JobInfo.NETWORK_TYPE_UNMETERED:android.app.job.JobInfo.NETWORK_TYPE_ANY)
            .setRequiresCharging(charging).build();
        android.app.job.JobInfo old=s.getPendingJob(id);
        if(old!=null&&old.getIntervalMillis()==next.getIntervalMillis()&&old.isRequireCharging()==charging&&java.util.Objects.equals(old.getRequiredNetwork(),next.getRequiredNetwork()))return;
        if(s.schedule(next)!=android.app.job.JobScheduler.RESULT_SUCCESS)AppDiagnostics.warn("RSS job not scheduled");
    }
    public static boolean rssNotificationsAllowed(){
        NotificationManager n=app.getSystemService(NotificationManager.class);
        if(n==null||!n.areNotificationsEnabled()||(Build.VERSION.SDK_INT>=33&&app.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED))return false;
        NotificationChannel channel=n.getNotificationChannel("pea-rss-alerts");
        return channel==null||channel.getImportance()!=NotificationManager.IMPORTANCE_NONE;
    }
    public static boolean postRssAlert(String key,long item,String title,String source){
        if(!rssNotificationsAllowed()||item<=0||key==null||!key.matches("[0-9a-f]{64}"))return false;
        try{
            NotificationManager n=app.getSystemService(NotificationManager.class);
            n.createNotificationChannel(new NotificationChannel("pea-rss-alerts","RSS matches",NotificationManager.IMPORTANCE_DEFAULT));
            Intent i=new Intent(app,MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP)
                .setData(Uri.parse("pea-rss:"+item+":"+key));
            PendingIntent pi=PendingIntent.getActivity(app,0,i,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
            Notification notification=new Notification.Builder(app,"pea-rss-alerts").setContentTitle(title).setContentText(source)
                .setStyle(new Notification.BigTextStyle().bigText(title+"\n"+source)).setSmallIcon(android.R.drawable.ic_dialog_info)
                .setAutoCancel(true).setOnlyAlertOnce(true).setVisibility(Notification.VISIBILITY_SECRET)
                .setContentIntent(pi).build();
            n.notify("rss-"+key,0,notification);return true;
        }catch(RuntimeException e){AppDiagnostics.warn("RSS notification delivery failed",e);return false;}
    }
    public static boolean postReminder(String id,String title,String description,String note,String block,long sent){
        return postReminder(id,title,description,note,block,sent,"note","");
    }
    public static boolean postReminder(String id,String title,String description,String note,String block,long sent,String kind,String item){
        if(!notificationsAllowed())return false;
        try{
            NotificationManager n=app.getSystemService(NotificationManager.class);
            n.createNotificationChannel(new NotificationChannel("pea-reminders","Planner reminders",NotificationManager.IMPORTANCE_HIGH));
            Notification.Builder b=new Notification.Builder(app,"pea-reminders").setContentTitle(title).setContentText(description)
                .setStyle(new Notification.BigTextStyle().bigText(description)).setSmallIcon(android.R.drawable.ic_dialog_info)
                .setAutoCancel(true).setVisibility(Notification.VISIBILITY_SECRET);
            Intent i=new Intent(app,MainActivity.class).setFlags(Intent.FLAG_ACTIVITY_CLEAR_TOP|Intent.FLAG_ACTIVITY_SINGLE_TOP);
            if(note!=null&&note.matches("[0-9a-fA-F-]{36}")){
                if(block!=null&&block.matches("[0-9a-fA-F-]{36}"))i.setData(Uri.parse("pea-reminder-view:"+note+":"+block));
                else if("task".equals(kind)||"event".equals(kind))i.setData(Uri.parse("pea-planner:"+kind+":"+note+(item!=null&&item.matches("[0-9a-fA-F-]{36}")?":"+item:"")));
                else i.setData(Uri.parse("pea-note:"+note));
            }
            b.setContentIntent(PendingIntent.getActivity(app,id.hashCode(),i,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT));
            if(!note.isEmpty()&&!block.isEmpty()&&sent>0){
                for(String op:new String[]{"snooze","dismiss"}){
                    Intent action=new Intent(app,ReminderReceiver.class).setAction(ReminderReceiver.ACTION)
                        .setData(Uri.parse("pea-reminder:"+id+"/"+sent+"/"+op))
                        .putExtra("note",note).putExtra("block",block).putExtra("operation",op).putExtra("sent",sent);
                    PendingIntent pi=PendingIntent.getBroadcast(app,0,action,PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
                    b.addAction(new Notification.Action.Builder(null,"snooze".equals(op)?"Snooze 10 min":"Done",pi).build());
                }
            }
            n.notify(id,0,b.build());return true;
        }catch(RuntimeException e){AppDiagnostics.warn("Reminder notification delivery failed",e);return false;}
    }
    public static void removeReminder(String id){
        NotificationManager n=app.getSystemService(NotificationManager.class);if(n!=null)n.cancel(id,0);
    }
}
