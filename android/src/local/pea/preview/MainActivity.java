package local.pea.preview;

import android.Manifest;
import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.nfc.NdefMessage;
import android.nfc.NdefRecord;
import android.nfc.NfcAdapter;
import android.nfc.Tag;
import android.nfc.cardemulation.CardEmulation;
import android.nfc.tech.*;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.*;
import android.view.WindowInsets;
import android.widget.FrameLayout;
import android.widget.Toast;
import android.util.Base64;
import org.json.JSONObject;
import com.chaquo.python.Python;
import com.chaquo.python.android.AndroidPlatform;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;

public final class MainActivity extends Activity {
    static final String ORIGIN="http://127.0.0.1:"+BuildConfig.RUNTIME_PORT;
    private static volatile String sessionToken;
    private volatile RuntimeClient remoteRuntime;
    private final java.util.concurrent.ExecutorService runtimeState=java.util.concurrent.Executors.newSingleThreadExecutor();
    private final java.util.concurrent.ExecutorService runtimeAdmission=java.util.concurrent.Executors.newSingleThreadExecutor();
    private synchronized RuntimeClient runtimeLease(){
        if(remoteRuntime==null)remoteRuntime=new RuntimeClient(getApplicationContext(),client->ui.post(()->runtimeDisconnected(client)));
        return remoteRuntime;
    }
    private synchronized void releaseRuntimeLease(){
        RuntimeClient old=remoteRuntime;remoteRuntime=null;
        if(old!=null)old.close();
    }
    private void updateRuntimeState(){
        if(!BuildConfig.RUNTIME_PILOT)return;
        RuntimeClient client=remoteRuntime;
        if(client==null||runtimeState.isShutdown())return;
        boolean active=resumed,recording=active&&"/notes/edit/".equals(currentPath);
        long sequence=RuntimeClient.nextStateSequence();
        runtimeState.execute(()->{try{if(client==remoteRuntime)client.stateAt(sequence,active,recording);}catch(Exception e){AppDiagnostics.warn("Runtime state unavailable",e);}});
    }
    private void restoreRuntimeSchedules()throws Exception{
        if(!BuildConfig.RUNTIME_PILOT){EmbeddedRuntime.restoreSchedules(getApplicationContext());return;}
        RuntimeClient client=remoteRuntime;
        if(client!=null){client.restore();return;}
        // Only the runtime process changes system alarms/job registrations.
        // On the native home, the foreground deadline timer is read-only.
        java.io.File directory=new java.io.File(getFilesDir(),"pea-data");
        if(!directory.exists())return;
        try(RuntimeClient temporary=new RuntimeClient(getApplicationContext())){temporary.restore();}
        armNativeHomeReminder();

    }
    private void armNativeHomeReminder(){
        if(!BuildConfig.RUNTIME_PILOT)return;
        NativeSchedule.Plan plan=NativeSchedule.plan(new java.io.File(getFilesDir(),"pea-data"),AndroidSystem.notificationsAllowed(),System.currentTimeMillis()/1000);
        ui.post(()->{if(!isDestroyed()&&nativeHome&&web==null&&resumed){AndroidSystem.nativeHomeTimer(true);AndroidSystem.foregroundDeadline(plan.reminder);}});
    }

    private static synchronized String startRuntime(android.content.Context context){
        if(sessionToken!=null)return sessionToken;
        EmbeddedRuntime.prepare(context);
        byte[] random=new byte[32];new java.security.SecureRandom().nextBytes(random);
        String token=hex(random);
        Python.getInstance().getModule("pea_runtime").callAttr("start",context.getFilesDir().getAbsolutePath(),context.getApplicationInfo().nativeLibraryDir,token,BuildConfig.RUNTIME_PORT);
        sessionToken=token;return token;
    }
    private static final int PICK_IMAGE=11, SAVE_IMAGE=12, CAMERA=13;
    private volatile String currentPath="";
    private volatile String pendingNotesCapture="";
    private static final String NOTES_CAPTURE="mnml.quick_capture";
    private void publishNotesShortcut(){
        try{
            android.content.pm.ShortcutManager manager=getSystemService(android.content.pm.ShortcutManager.class);
            if(manager==null||manager.getDynamicShortcuts().stream().anyMatch(x->"quick-note".equals(x.getId())))return;
            Intent capture=new Intent(this,MainActivity.class).setAction(NOTES_CAPTURE);
            android.content.pm.ShortcutInfo item=new android.content.pm.ShortcutInfo.Builder(this,"quick-note")
                .setShortLabel(getString(R.string.quick_note)).setLongLabel(getString(R.string.new_note)).setIntent(capture)
                .setIcon(android.graphics.drawable.Icon.createWithResource(this,R.mipmap.mnml_icon)).build();
            manager.addDynamicShortcuts(Collections.singletonList(item));
        }catch(RuntimeException e){AppDiagnostics.warn("Notes shortcut unavailable",e);}
    }
    private boolean selectAllItem(android.view.MenuItem item){
        if(item.getItemId()==android.R.id.selectAll)return true;
        try{String name=getResources().getResourceEntryName(item.getItemId());if(name.equals("select_all")||name.equals("selectAll"))return true;}catch(android.content.res.Resources.NotFoundException ignored){}
        CharSequence title=item.getTitle();
        if(title!=null){
            String label=title.toString();
            if(label.equals(getString(android.R.string.selectAll)))return true;
            if(label.equalsIgnoreCase("Select all")||label.equalsIgnoreCase("Seleziona tutto"))return true;
        }
        return false;
    }
    private android.view.ActionMode.Callback notesSelectionCallback(final WebView owner,final android.view.ActionMode.Callback delegate){
        if(!onPage("/notes/edit/"))return delegate;
        return new android.view.ActionMode.Callback2(){
            @Override public boolean onCreateActionMode(android.view.ActionMode m,android.view.Menu menu){return delegate.onCreateActionMode(m,menu);}
            @Override public boolean onPrepareActionMode(android.view.ActionMode m,android.view.Menu menu){return delegate.onPrepareActionMode(m,menu);}
            @Override public void onDestroyActionMode(android.view.ActionMode m){delegate.onDestroyActionMode(m);}
            @Override public void onGetContentRect(android.view.ActionMode m,android.view.View v,android.graphics.Rect rect){
                if(delegate instanceof android.view.ActionMode.Callback2)((android.view.ActionMode.Callback2)delegate).onGetContentRect(m,v,rect);
                else super.onGetContentRect(m,v,rect);
            }
            @Override public boolean onActionItemClicked(android.view.ActionMode m,android.view.MenuItem item){
                if(owner!=web||!onPage("/notes/edit/")||!selectAllItem(item))return delegate.onActionItemClicked(m,item);
                owner.evaluateJavascript("window.peaNotesSelectAll ? window.peaNotesSelectAll() : false",result->{
                    if(owner!=web||!onPage("/notes/edit/"))return;
                    if("true".equals(result))m.finish();else delegate.onActionItemClicked(m,item);
                });
                return true;
            }
        };
    }
    private String currentTheme="dark", currentLanguage="en";
    private int dialogBackground=0xff111111,dialogForeground=Color.WHITE,dialogAccent=0xffff5ca8;
    private boolean backPending;
    private android.window.OnBackInvokedCallback backCallback;
    private String pendingPath, lastTrustedPage="/", rendererRecoveryPath;
    private static long lastRendererRecovery;
    private boolean rendererRecovering;
    private final Handler ui=new Handler(Looper.getMainLooper());
    private volatile WebView web;
    private FrameLayout shellRoot;
    private NativeLauncher nativeLauncher;
    private boolean nativeHome, runtimeReady, launcherPageReady;
    private long runtimeAttempt;
    private boolean runtimeConnecting, runtimeLost;
    private long lastRuntimeReconnect;
    private android.widget.Button runtimeRetry;
    private int launcherScroll;
    // Reclaim only a fully committed home document, never a live editor.
    private static final long HOME_RECLAIM_MS=20000;
    private static final int SESSION_LIMIT=512*1024;
    private static final Set<String> SESSION_KEYS=new HashSet<>(Arrays.asList("mnml-view-position-v1","rss-reading-context","notes-reading-order","notes-return"));
    private volatile String launcherSession="";
    private boolean sessionRestorePending;
    private final Runnable reclaimHome=this::reclaimHome;
    private final HomeReclaimAttempt homeSnapshot=new HomeReclaimAttempt();
    private static final long SNAPSHOT_TIMEOUT_MS=4000, SNAPSHOT_RETRY_MS=1000;
    private long webGeneration;
    private Runnable snapshotTimeout;


    private NfcAdapter adapter;
    private CardEmulation hce;
    private ComponentName service;
    private volatile boolean resumed,reading;
    private boolean emulating;
    private int notesAwake;
    private volatile long epoch;
    private ValueCallback<Uri[]> chooser;
    private PermissionRequest pendingCamera;
    private byte[] pendingPng;
    private NativeExport export;
    private NativeCapture capture;
    private TetrisTilt tetrisTilt;
    private DiceShake diceShake;
    private MonitorSensors monitorSensors;
    private MonitorInstruments monitorInstruments;
    private MeasurementCamera measurementCamera;
    private HeartCapture heartCapture;
    private MeshRadio meshRadio;
    private MorseLight morse;
    private MorseAudio morseAudio;
    private RssStreamPlayer rssStream;
    private long rssStreamEpoch;
    private void stopRssStream(){rssStreamEpoch++;if(rssStream!=null)rssStream.close();}

    private boolean morseAwake;
    private void stopMorse(){if(morse!=null)morse.stop();if(morseAudio!=null)morseAudio.stop();if(morseAwake){morseAwake=false;if(notesAwake==0&&!heartAwake)getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);}}
    private static final String MESH_NOTIFICATION_CHANNEL="communicator_direct";
    private static final int MESH_NOTIFICATION_ID=7106;
    private String meshVisibleRoom="";
    private boolean meshNotificationsAllowed(){
        android.app.NotificationManager nm=getSystemService(android.app.NotificationManager.class);
        return nm!=null&&nm.areNotificationsEnabled()&&(android.os.Build.VERSION.SDK_INT<33||checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)==PackageManager.PERMISSION_GRANTED);
    }
    private void clearMeshNotification(){
        android.app.NotificationManager nm=getSystemService(android.app.NotificationManager.class);
        if(nm!=null)nm.cancel(MESH_NOTIFICATION_ID);
    }
    private void notifyMeshDirect(){
        if(!resumed||!meshNotificationsAllowed())return;
        android.app.NotificationManager nm=getSystemService(android.app.NotificationManager.class);
        String title="it".equals(currentLanguage)?"Nuovo messaggio privato":"New direct message";
        android.app.NotificationChannel channel=new android.app.NotificationChannel(MESH_NOTIFICATION_CHANNEL,"Comms",android.app.NotificationManager.IMPORTANCE_DEFAULT);
        channel.setShowBadge(false);channel.setLockscreenVisibility(android.app.Notification.VISIBILITY_SECRET);
        nm.createNotificationChannel(channel);
        android.app.Notification notification=new android.app.Notification.Builder(this,MESH_NOTIFICATION_CHANNEL)
            .setSmallIcon(R.drawable.mnml_dot).setContentTitle(title).setVisibility(android.app.Notification.VISIBILITY_SECRET)
            .setLocalOnly(true).setShowWhen(false).setOnlyAlertOnce(false).setAutoCancel(true)
            .setTimeoutAfter(60000L).build();
        try{nm.notify(MESH_NOTIFICATION_ID,notification);}catch(SecurityException ignored){}
    }
    private static final int MESH_PICK=26, MESH_CAPTURE_PERMISSION=27;
    private static final int MESH_ENABLE_BLUETOOTH=30;
    private boolean meshHandoff,meshHandoffResult;
    private long meshHandoffEpoch,meshHandoffUntil;
    private int meshHandoffToken;
    private String meshHandoffKind="";
    private Uri meshPicked;
    private boolean meshCaptureGranted;
    private boolean meshHandoffValid(){return meshHandoff&&android.os.SystemClock.elapsedRealtime()<meshHandoffUntil;}
    private void beginMeshHandoff(int token,String kind){
        meshHandoff=true;meshHandoffResult=false;meshHandoffToken=token;meshHandoffKind=kind;meshPicked=null;
        meshHandoffUntil=android.os.SystemClock.elapsedRealtime()+60000;final long generation=++meshHandoffEpoch;
        meshRadio.suspendForPicker();stop(false);
        ui.postDelayed(()->{if(meshHandoff&&meshHandoffEpoch==generation){meshRadio.stop();meshPicked=null;}},60000);
    }
    private void finishMeshHandoff(){
        if(!resumed||!meshHandoff||!meshHandoffResult)return;
        final boolean valid=meshHandoffValid()&&onPage("/instruments/")&&meshRadio.foreground();
        final int token=meshHandoffToken;final long generation=meshHandoffEpoch;final String kind=meshHandoffKind;final Uri uri=meshPicked;final boolean granted=meshCaptureGranted;
        meshHandoff=false;meshHandoffResult=false;meshPicked=null;meshHandoffKind="";
        if(!valid){meshRadio.stop();web.evaluateJavascript("window.peaMeshForeground&&window.peaMeshForeground(false)",null);return;}
        meshRadio.resumeAfterPicker();
        if(!kind.startsWith("pick:")){
            web.evaluateJavascript("window.peaMeshCaptureReady&&window.peaMeshCaptureReady("+token+","+JSONObject.quote(kind)+","+granted+")",null);return;
        }
        if(uri==null){meshAttachmentResult(token,generation,"","","");return;}
        new Thread(()->{
            String mime="",encoded="",error="";
            try{
                String type=getContentResolver().getType(uri);
                if(type==null)throw new IOException();
                if(type.startsWith("image/")&&kind.equals("pick:image")){
                    android.graphics.BitmapFactory.Options bounds=new android.graphics.BitmapFactory.Options();bounds.inJustDecodeBounds=true;
                    try(InputStream in=getContentResolver().openInputStream(uri)){android.graphics.BitmapFactory.decodeStream(in,null,bounds);}
                    if(bounds.outWidth<1||bounds.outHeight<1||bounds.outWidth>20000||bounds.outHeight>20000)throw new IOException();
                    android.graphics.BitmapFactory.Options opts=new android.graphics.BitmapFactory.Options();opts.inSampleSize=1;
                    while(Math.max(bounds.outWidth,bounds.outHeight)/opts.inSampleSize>768)opts.inSampleSize*=2;
                    android.graphics.Bitmap bitmap;
                    try(InputStream in=getContentResolver().openInputStream(uri)){bitmap=android.graphics.BitmapFactory.decodeStream(in,null,opts);}
                    if(bitmap==null)throw new IOException();
                    byte[] data=null;
                    try{
                        for(int quality=75;quality>=15;quality-=15){ByteArrayOutputStream out=new ByteArrayOutputStream();if(!bitmap.compress(android.graphics.Bitmap.CompressFormat.JPEG,quality,out))throw new IOException();data=out.toByteArray();if(data.length<=MeshRooms.MAX_MEDIA)break;Arrays.fill(data,(byte)0);data=null;}
                        if(data==null)throw new IOException();mime="image/jpeg";encoded=Base64.encodeToString(data,Base64.NO_WRAP);
                    }finally{bitmap.recycle();if(data!=null)Arrays.fill(data,(byte)0);}
                }else if(type.startsWith(kind.substring(5)+"/")){
                    if("audio/x-wav".equals(type))type="audio/wav";
                    if(!Arrays.asList(MeshRooms.MIME).contains(type))throw new IOException();
                    byte[] data;
                    try(InputStream in=getContentResolver().openInputStream(uri)){if(in==null)throw new IOException();data=MeshProtocol.bounded(in,MeshRooms.MAX_MEDIA);}
                    try{if(!MeshRooms.Content.matches(Arrays.asList(MeshRooms.MIME).indexOf(type),data))throw new IOException();mime=type;encoded=Base64.encodeToString(data,Base64.NO_WRAP);}
                    finally{Arrays.fill(data,(byte)0);}
                }else throw new IOException();
            }catch(Exception e){error="Attachment unavailable";mime="";encoded="";}
            final String m=mime,b=encoded,e=error;ui.post(()->meshAttachmentResult(token,generation,m,b,e));
        },"mnml-attachment-read").start();
    }
    private void meshAttachmentResult(int token,long generation,String mime,String data,String error){
        if(resumed&&meshHandoffEpoch==generation&&onPage("/instruments/")&&meshRadio.foreground())
            web.evaluateJavascript("window.peaMeshAttachment&&window.peaMeshAttachment("+token+","+JSONObject.quote(mime)+","+JSONObject.quote(data)+","+JSONObject.quote(error)+")",null);
    }
    private boolean meshPrivacy;
    private void setMeshPrivacy(boolean enabled){
        meshPrivacy=enabled;
        if(enabled)getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
        else getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
    }
    private volatile String armedCapture="";
    private volatile long captureUntil,captureBytes;
    private volatile int captureSeconds;

    @Override public void onCreate(Bundle state) {
        super.onCreate(state);
        AndroidSystem.initialize(this);
        pendingPath=intentPath(getIntent());
        ui.post(this::publishNotesShortcut);
        if(state!=null&&pendingPath==null){
            String restored=state.getString("mnml.rendererRecovery");
            if(restored!=null&&page(Uri.parse(ORIGIN+restored)))pendingPath="/".equals(restored)?null:restored;
        }
        nativeLauncher=new NativeLauncher(this,new NativeLauncher.Actions(){
            public void open(String route){openRoute(route);}
            public void changed(){refreshNativeHome();}
        });
        getWindow().setStatusBarColor(Color.BLACK);
        getWindow().setNavigationBarColor(Color.BLACK);
        shellRoot=new FrameLayout(this);
        shellRoot.setBackgroundColor(dialogBackground);
        shellRoot.setOnApplyWindowInsetsListener((view,insets)->{
            if(android.os.Build.VERSION.SDK_INT>=30) {
                android.graphics.Insets bars=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout()|WindowInsets.Type.ime());
                view.setPadding(bars.left,bars.top,bars.right,bars.bottom);
                return WindowInsets.CONSUMED;
            }
            return insets;
        });
        if(android.os.Build.VERSION.SDK_INT>=30)getWindow().setDecorFitsSystemWindows(false);
        setContentView(shellRoot);
        shellRoot.requestApplyInsets();
        if(android.os.Build.VERSION.SDK_INT>=33){backCallback=this::navigateBack;getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT,backCallback);}
        if(pendingPath==null&&nativeLauncher.canStart())showNativeHome();
        else initWeb();
    }
    private void applyNativePalette(){
        currentTheme=nativeLauncher.light()?"light":"dark";
        currentLanguage=nativeLauncher.language();
        dialogBackground=nativeLauncher.background();
        dialogForeground=nativeLauncher.light()?Color.BLACK:Color.WHITE;
        dialogAccent=nativeLauncher.accent();
        shellRoot.setBackgroundColor(dialogBackground);
        getWindow().setStatusBarColor(dialogBackground);getWindow().setNavigationBarColor(dialogBackground);
        if(android.os.Build.VERSION.SDK_INT>=30){
            android.view.WindowInsetsController controller=getWindow().getInsetsController();
            if(controller!=null){int mask=android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;controller.setSystemBarsAppearance(nativeLauncher.light()?mask:0,mask);}
        }else getWindow().getDecorView().setSystemUiVisibility(nativeLauncher.light()?android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR|android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR:0);
    }
    private void showNativeHome(){
        if(rendererRecovering||isDestroyed()||nativeHome)return;
        nativeHome=true;currentPath="/";lastTrustedPage="/";
        if(web!=null){web.setVisibility(android.view.View.GONE);web.onPause();}
        applyNativePalette();shellRoot.addView(nativeLauncher.build(),new FrameLayout.LayoutParams(-1,-1));
        nativeLauncher.restoreScroll(launcherScroll);
        scheduleHomeReclaim();
    }
    private void refreshNativeHome(){
        if(!nativeHome)return;
        launcherScroll=nativeLauncher.scrollY();
        applyNativePalette();shellRoot.addView(nativeLauncher.build(),new FrameLayout.LayoutParams(-1,-1));
        nativeLauncher.restoreScroll(launcherScroll);
    }
    private void invalidateHomeSnapshot(){
        ui.removeCallbacks(reclaimHome);
        if(snapshotTimeout!=null){ui.removeCallbacks(snapshotTimeout);snapshotTimeout=null;}
        homeSnapshot.reset();
    }
    private void scheduleHomeReclaim(){
        ui.removeCallbacks(reclaimHome);
        if(nativeHome&&web!=null&&launcherPageReady&&!homeSnapshot.pending()&&homeSnapshot.retry())
            ui.postDelayed(reclaimHome,HOME_RECLAIM_MS);
    }
    private void retryHomeSnapshot(WebView candidate,long generation,String reason){
        // No user content or session-storage values in diagnostics.
        AppDiagnostics.warn("Home snapshot "+reason);
        if(candidate==web&&generation==webGeneration&&nativeHome&&launcherPageReady&&
            !isDestroyed()&&homeSnapshot.retry()){
            ui.removeCallbacks(reclaimHome);
            ui.postDelayed(reclaimHome,SNAPSHOT_RETRY_MS);
        }
    }
    private boolean homeReclaimSafe(WebView candidate){
        return candidate!=null&&candidate==web&&nativeHome&&launcherPageReady&&onPage("/")&&(runtimeReady||BuildConfig.RUNTIME_PILOT&&runtimeLost&&!runtimeConnecting)&&
            !rendererRecovering&&!isDestroyed()&&!backPending&&chooser==null&&pendingCamera==null&&pendingPng==null&&
            !meshHandoff&&(export==null||!export.busy())&&(capture==null||!capture.busy());
    }
    private void reclaimHome(){
        final WebView candidate=web;
        if(!homeReclaimSafe(candidate)){scheduleHomeReclaim();return;}
        final long generation=webGeneration;
        final long ticket=homeSnapshot.begin();
        if(ticket==0)return;
        ui.removeCallbacks(reclaimHome);
        snapshotTimeout=()->{
            if(!homeSnapshot.finish(ticket))return;
            snapshotTimeout=null;
            retryHomeSnapshot(candidate,generation,"timeout");
        };
        ui.postDelayed(snapshotTimeout,SNAPSHOT_TIMEOUT_MS);
        // Only committed home navigation metadata crosses the lifecycle
        // boundary. Never destroy the WebView on invalid/missing snapshots.
        try{
            candidate.evaluateJavascript("(()=>{try{const keys=['mnml-view-position-v1','rss-reading-context','notes-reading-order','notes-return'];const out={};for(const key of keys){const value=sessionStorage.getItem(key);if(value!==null)out[key]=value;}const raw=JSON.stringify(out);return raw.length<=524288?raw:null;}catch{return null;}})()",encoded->{
                if(!homeSnapshot.finish(ticket))return;
                if(snapshotTimeout!=null){ui.removeCallbacks(snapshotTimeout);snapshotTimeout=null;}
                if(generation!=webGeneration||candidate!=web)return;
                if(!homeReclaimSafe(candidate)){retryHomeSnapshot(candidate,generation,"busy");return;}
                try{
                    Object result=new org.json.JSONTokener(encoded==null?"null":encoded).nextValue();
                    if(!(result instanceof String)||((String)result).length()>SESSION_LIMIT)throw new IllegalArgumentException();
                    JSONObject parsed=new JSONObject((String)result);
                    Iterator<String> keys=parsed.keys();
                    while(keys.hasNext()){
                        String key=keys.next();
                        if(!SESSION_KEYS.contains(key)||!(parsed.get(key) instanceof String))throw new IllegalArgumentException();
                    }
                    launcherSession=parsed.toString();sessionRestorePending=true;
                }catch(Exception e){retryHomeSnapshot(candidate,generation,"invalid");return;}
                releaseHomeWeb(candidate);
            });
        }catch(RuntimeException failure){
            if(homeSnapshot.finish(ticket)){
                if(snapshotTimeout!=null){ui.removeCallbacks(snapshotTimeout);snapshotTimeout=null;}
                retryHomeSnapshot(candidate,generation,"unavailable");
            }
        }
    }
    private void releaseHomeWeb(WebView candidate){
        if(!homeReclaimSafe(candidate))return;
        invalidateHomeSnapshot();webGeneration++;runtimeAttempt++;runtimeConnecting=false;runtimeLost=false;clearRuntimeRetry();
        runtimeReady=false;launcherPageReady=false;web=null;
        candidate.removeJavascriptInterface("PeaNative");
        if(candidate.getParent() instanceof android.view.ViewGroup)((android.view.ViewGroup)candidate.getParent()).removeView(candidate);
        candidate.destroy();
        // Navigation already stopped all hardware. Keep inactive helper
        // instances until Activity destruction, so a late callback cannot
        // target a newly allocated helper or race with a native file copy.
        stopRssStream();stopMorse();stopHeart();stop(false);
        if(BuildConfig.RUNTIME_PILOT){
            RuntimeClient client=remoteRuntime;
            if(client!=null)drainRuntimeLease(client,runtimeAttempt,RuntimeClient.nextStateSequence());
            else new Thread(this::armNativeHomeReminder,"mnml-home-reminder").start();
        }

    }
    private void drainRuntimeLease(RuntimeClient client,long attempt,long sequence){
        if(client!=remoteRuntime||attempt!=runtimeAttempt||web!=null||!nativeHome||isDestroyed()||isFinishing()||runtimeAdmission.isShutdown())return;
        runtimeAdmission.execute(()->{
            boolean idle=false;
            try{idle=client.drain(sequence);}catch(Exception e){AppDiagnostics.warn("Runtime drain unavailable",e);}
            final boolean complete=idle;
            ui.post(()->{
                if(client!=remoteRuntime||attempt!=runtimeAttempt||web!=null||!nativeHome||isDestroyed()||isFinishing())return;
                if(complete){
                    releaseRuntimeLease();
                    new Thread(this::armNativeHomeReminder,"mnml-home-reminder").start();
                }
                else ui.postDelayed(()->drainRuntimeLease(client,attempt,sequence),1000);
            });
        });
    }
    private void hideNativeHome(){
        if(!nativeHome)return;
        invalidateHomeSnapshot();webGeneration++;
        if(BuildConfig.RUNTIME_PILOT)AndroidSystem.nativeHomeTimer(false);
        launcherScroll=nativeLauncher.scrollY();nativeHome=false;nativeLauncher.release();
        if(web!=null){web.setBackgroundColor(dialogBackground);web.setVisibility(android.view.View.INVISIBLE);if(resumed)web.onResume();}
    }
    private void openRoute(String path){
        if(!page(Uri.parse(ORIGIN+path))||rendererRecovering||isDestroyed())return;
        hideNativeHome();pendingPath=path;
        if(web==null)initWeb();
        else if(runtimeReady){pendingPath=null;web.loadUrl(ORIGIN+path);}
        else if(BuildConfig.RUNTIME_PILOT&&!runtimeConnecting)connectWebRuntime();
    }
    @Override public void onConfigurationChanged(android.content.res.Configuration config){
        super.onConfigurationChanged(config);if(nativeHome)refreshNativeHome();
    }
    private void initWeb(){
        if(web!=null||isDestroyed()||rendererRecovering)return;
        webGeneration++;
        if(export==null){
            export=new NativeExport(this);
            capture=new NativeCapture(this);
            tetrisTilt=new TetrisTilt(this);
            diceShake=new DiceShake(this);
            monitorSensors=new MonitorSensors(this);
            monitorInstruments=new MonitorInstruments(this);
            measurementCamera=new MeasurementCamera(this);
            heartCapture=new HeartCapture(this);
            meshRadio=new MeshRadio(this);
            morse=new MorseLight(this);
            morseAudio=new MorseAudio(this);
            rssStream=new RssStreamPlayer(this);
        }
        web=new WebView(this){
            @Override public android.view.ActionMode startActionMode(android.view.ActionMode.Callback callback,int type){
                return super.startActionMode(notesSelectionCallback(this,callback),type);
            }
            @Override public android.view.inputmethod.InputConnection onCreateInputConnection(android.view.inputmethod.EditorInfo attrs){
                android.view.inputmethod.InputConnection connection=super.onCreateInputConnection(attrs);
                if(meshPrivacy&&attrs!=null)attrs.imeOptions|=android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING;
                if(connection!=null&&onPage("/notes/edit/")){
                    WebView owner=this;
                    return new android.view.inputmethod.InputConnectionWrapper(connection,false){
                        @Override public boolean performContextMenuAction(int id){
                            if(id!=android.R.id.selectAll||!"/notes/edit/".equals(currentPath))return super.performContextMenuAction(id);
                            runOnUiThread(()->{
                                if(owner!=web||!onPage("/notes/edit/"))return;
                                owner.evaluateJavascript("window.peaNotesSelectAll ? window.peaNotesSelectAll() : false",result->{
                                    if(owner==web&&onPage("/notes/edit/")&&!"true".equals(result)){
                                        Handler handler=connection.getHandler();
                                        if(handler!=null)handler.post(()->connection.performContextMenuAction(id));else connection.performContextMenuAction(id);
                                    }
                                });
                            });
                            return true;
                        }
                    };
                }
                return connection;
            }
        };
        web.setBackgroundColor(dialogBackground);
        // Retain packaged HTTP cache across deliberate warm reclamation.
        if(!sessionRestorePending)web.clearCache(true); // HTTP cache only; never clear user storage.
        web.setSaveEnabled(false);
        web.setImportantForAutofill(android.view.View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
        shellRoot.addView(web,new FrameLayout.LayoutParams(-1,-1));
        adapter=NfcAdapter.getDefaultAdapter(this);
        service=new ComponentName(this,NdefService.class);
        if(adapter!=null && getPackageManager().hasSystemFeature(PackageManager.FEATURE_NFC_HOST_CARD_EMULATION)) {
            try { hce=CardEmulation.getInstance(adapter); hce.removeAidsForService(service,CardEmulation.CATEGORY_OTHER); }
            catch(RuntimeException ignored){hce=null;}
        }

        WebView.setWebContentsDebuggingEnabled(false);
        WebSettings settings=web.getSettings();
        enableLocalJavaScript(settings);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(true); // scoped content URIs from the system image picker
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        settings.setBlockNetworkLoads(false);
        settings.setCacheMode(WebSettings.LOAD_DEFAULT);
        settings.setOffscreenPreRaster(false);
        settings.setSupportMultipleWindows(false);
        settings.setJavaScriptCanOpenWindowsAutomatically(false);
        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(web,false);
        web.addJavascriptInterface(new Bridge(web),"PeaNative");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                if(request.isForMainFrame()&&page(request.getUrl()))return false;
                Uri uri=request.getUrl();
                if(request.isForMainFrame()&&request.hasGesture()&&!trusted(uri)&&
                        ("https".equals(uri.getScheme())||"http".equals(uri.getScheme()))&&uri.getHost()!=null&&uri.getUserInfo()==null){
                    showThemed(dialogBuilder()
                        .setMessage(local("Open this link in your browser?","Aprire questo link nel browser?")+"\n"+uri)
                        .setNegativeButton(local("Cancel","Annulla"),null)
                        .setPositiveButton(local("Open","Apri"),(dialog,which)->{
                            try{startActivity(new Intent(Intent.ACTION_VIEW,uri));}
                            catch(RuntimeException e){Toast.makeText(MainActivity.this,local("Browser unavailable","Browser non disponibile"),Toast.LENGTH_SHORT).show();}
                        }).create());
                }
                return true;
            }
            @Override public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
                return trusted(request.getUrl())?null:blocked(403,"Forbidden");
            }
            @Override public void doUpdateVisitedHistory(WebView view,String url,boolean reload){
                if(view==web&&url!=null&&page(Uri.parse(url)))lastTrustedPage=url.substring(ORIGIN.length());
            }
            @Override public boolean onRenderProcessGone(WebView view,RenderProcessGoneDetail detail){
                if(view!=web)return true;
                recoverRenderer(view,detail.didCrash());
                return true;
            }
            @Override public void onPageCommitVisible(WebView view,String url){
                if(view==web&&!nativeHome&&!rendererRecovering)view.setVisibility(android.view.View.VISIBLE);
            }
            @Override public void onPageFinished(WebView view,String url){
                if(view!=web||rendererRecovering)return;
                launcherPageReady=onPage("/")&&trusted(Uri.parse(url))&&"/".equals(Uri.parse(url).getPath());
                if(launcherPageReady&&nativeLauncher.synchronizedAppearance()){showNativeHome();scheduleHomeReclaim();}
                else if(!nativeHome)view.setVisibility(android.view.View.VISIBLE);
            }
            @Override public void onPageStarted(WebView view,String url,android.graphics.Bitmap icon) {
                if(view!=web)return;
                invalidateHomeSnapshot();webGeneration++;launcherPageReady=false;
                if(nativeHome&&url!=null&&page(Uri.parse(url))&&!"/".equals(Uri.parse(url).getPath()))hideNativeHome();
                if(url!=null&&page(Uri.parse(url)))lastTrustedPage=url.substring(ORIGIN.length());
                export.cancelPreparation();
                stopRssStream();stopMorse();tetrisTilt.stop();
                diceShake.stop();
                monitorSensors.stop();
                monitorInstruments.stop();measurementCamera.stop();stopHeart();if(meshRadio!=null)meshRadio.stop();clearMeshNotification();meshVisibleRoom="";setMeshPrivacy(false);
                clearNotesAwake();
                currentPath=page(Uri.parse(url))?Uri.parse(url).getPath():"";
                AndroidSystem.setNotesRecording(resumed&&"/notes/edit/".equals(currentPath));updateRuntimeState();
                stop(false);
                if(pendingCamera!=null){pendingCamera.deny();pendingCamera=null;}
            }
        });
        web.setWebChromeClient(new WebChromeClient() {
            @Override public boolean onConsoleMessage(ConsoleMessage message) {
                // Routine console output is not useful in production. Keep
                // a bounded error signal, never page text or URL parameters.
                if (message.messageLevel()==ConsoleMessage.MessageLevel.ERROR)
                    AppDiagnostics.warn("WebView script/resource error");
                return true;
            }

            @Override public boolean onJsPrompt(WebView view,String url,String message,String value,JsPromptResult result){return jsPrompt(url,message,value,result);}
            @Override public boolean onJsConfirm(WebView view,String url,String message,JsResult result){return jsConfirm(url,message,result);}
            @Override public boolean onJsAlert(WebView view,String url,String message,JsResult result){if(!trusted(Uri.parse(url))){result.cancel();return true;}showThemed(dialogBuilder().setMessage(message).setPositiveButton(local("OK","Conferma"),(d,w)->result.confirm()).setOnCancelListener(d->result.confirm()).create());return true;}
            @Override public boolean onJsBeforeUnload(WebView view,String url,String message,JsResult result){return jsConfirm(url,local("Leave this screen? Unsaved changes may be lost.","Uscire da questa schermata? Le modifiche non salvate potrebbero andare perse."),result);}
            @Override public boolean onShowFileChooser(WebView view,ValueCallback<Uri[]> cb,FileChooserParams params) {
                if(!validPage()){cb.onReceiveValue(null);return true;}
                String armed=armedCapture;armedCapture="";
                if(onPage("/media/")&&android.os.SystemClock.elapsedRealtime()<=captureUntil&&("image".equals(armed)||"video".equals(armed))){
                    String[] types=params.getAcceptTypes();boolean match=false;for(String group:types)for(String type:group.split(","))if(type.trim().startsWith(armed+"/"))match=true;
                    if(match){capture.start("video".equals(armed),captureBytes,captureSeconds,cb);return true;}
                }
                if(chooser!=null)chooser.onReceiveValue(null);
                chooser=cb;
                Intent i=new Intent(Intent.ACTION_OPEN_DOCUMENT).setType("*/*").addCategory(Intent.CATEGORY_OPENABLE);
                java.util.List<String> types=new ArrayList<>();
                for(String group:params.getAcceptTypes())for(String type:group.split(",")){
                    type=type.trim();if(type.matches("[a-zA-Z0-9.+-]+/[a-zA-Z0-9.*+-]+"))types.add(type);
                }
                if(types.size()==1)i.setType(types.get(0));else if(!types.isEmpty())i.putExtra(Intent.EXTRA_MIME_TYPES,types.toArray(new String[0]));
                try {startActivityForResult(i,PICK_IMAGE);} catch(RuntimeException e){chooser=null;cb.onReceiveValue(null);}
                return true;
            }
            @Override public void onPermissionRequest(PermissionRequest request) {
                if(!resumed||!trusted(request.getOrigin())||!capturePage()) {request.deny();return;}
                List<String> needed=new ArrayList<>();
                for(String resource:request.getResources()){
                    String permission;
                    if(PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)&&!onPage("/notes/edit/")&&!onPage("/instruments/"))permission=Manifest.permission.CAMERA;
                    else if(PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)&&!onPage("/codes/"))permission=Manifest.permission.RECORD_AUDIO;
                    else {request.deny();return;}
                    if(checkSelfPermission(permission)!=PackageManager.PERMISSION_GRANTED&&!needed.contains(permission))needed.add(permission);
                }
                if(needed.isEmpty())request.grant(request.getResources());
                else {if(pendingCamera!=null)pendingCamera.deny();pendingCamera=request;requestPermissions(needed.toArray(new String[0]),CAMERA);}
            }
            @Override public void onPermissionRequestCanceled(PermissionRequest request) {
                if(pendingCamera==request)pendingCamera=null;
            }
        });
        connectWebRuntime();
    }
    private void clearRuntimeRetry(){
        if(runtimeRetry!=null){shellRoot.removeView(runtimeRetry);runtimeRetry=null;}
    }
    private void offerRuntimeRetry(){
        if(isDestroyed()||rendererRecovering||web==null)return;
        clearRuntimeRetry();
        runtimeRetry=new android.widget.Button(this);
        runtimeRetry.setText(local("Local runtime unavailable. Tap to retry.","Runtime locale non disponibile. Tocca per riprovare."));
        runtimeRetry.setOnClickListener(v->connectWebRuntime());
        FrameLayout.LayoutParams lp=new FrameLayout.LayoutParams(-1,-2,android.view.Gravity.TOP);
        shellRoot.addView(runtimeRetry,lp);
    }
    private void runtimeDisconnected(RuntimeClient client){
        if(!BuildConfig.RUNTIME_PILOT||client!=remoteRuntime||isDestroyed()||isFinishing()||rendererRecovering)return;
        runtimeAttempt++;runtimeConnecting=false;runtimeReady=false;runtimeLost=true;
        releaseRuntimeLease();
        if(web==null||nativeHome){scheduleHomeReclaim();return;}
        // One automatic attempt per 30 seconds; repeated failures require
        // a deliberate retry. Preserve the existing document and its drafts.
        long now=android.os.SystemClock.elapsedRealtime();
        if(resumed&&(lastRuntimeReconnect==0||now-lastRuntimeReconnect>=30000)){
            lastRuntimeReconnect=now;connectWebRuntime();
        }else offerRuntimeRetry();
    }
    private boolean currentRuntimeAttempt(WebView candidate,RuntimeClient client,long attempt){
        return web==candidate&&candidate!=null&&attempt==runtimeAttempt&&
            (!BuildConfig.RUNTIME_PILOT||client==remoteRuntime)&&!isDestroyed()&&!isFinishing()&&!rendererRecovering;
    }
    private void runtimeConnectFailed(WebView candidate,RuntimeClient client,long attempt){
        if(!currentRuntimeAttempt(candidate,client,attempt))return;
        runtimeConnecting=false;runtimeReady=false;
        if(!BuildConfig.RUNTIME_PILOT){showStartupError();return;}
        runtimeLost=true;releaseRuntimeLease();
        long now=android.os.SystemClock.elapsedRealtime();
        if(BuildConfig.RUNTIME_RETIRE&&resumed&&!nativeHome&&(lastRuntimeReconnect==0||now-lastRuntimeReconnect>=30000)){
            lastRuntimeReconnect=now;
            ui.postDelayed(()->{if(web==candidate&&runtimeLost&&!runtimeConnecting&&!isDestroyed()&&!nativeHome)connectWebRuntime();},300);
        }else offerRuntimeRetry();
    }
    private void connectWebRuntime(){
        if(web==null||runtimeConnecting||isDestroyed()||isFinishing()||rendererRecovering)return;
        clearRuntimeRetry();runtimeConnecting=true;
        final WebView candidate=web;
        final long attempt=++runtimeAttempt;
        // Capture the initial state on the UI thread, not when startup happens
        // to run. Lifecycle changes can now supersede it even across Binder threads.
        final RuntimeClient startupClient=BuildConfig.RUNTIME_PILOT?runtimeLease():null;
        final boolean startupActive=resumed,startupRecording=startupActive&&"/notes/edit/".equals(currentPath);
        final long startupSequence=BuildConfig.RUNTIME_PILOT?RuntimeClient.nextStateSequence():0;
        Runnable connect=()->{
            try {
                String token=startupClient==null?startRuntime(getApplicationContext()):startupClient.startAt(startupSequence,startupActive,startupRecording);
                ui.post(()->{
                    if(!currentRuntimeAttempt(candidate,startupClient,attempt))return;
                    CookieManager.getInstance().setCookie(ORIGIN,"pea_session="+token+"; Path=/; HttpOnly; SameSite=Strict",ok->{
                        if(!currentRuntimeAttempt(candidate,startupClient,attempt))return;
                        if(!ok){runtimeConnectFailed(candidate,startupClient,attempt);return;}
                        runtimeConnecting=false;runtimeReady=true;runtimeLost=false;
                        clearRuntimeRetry();
                        if(candidate.getUrl()==null||pendingPath!=null)openInitial();
                        // A live page is not reloaded and its outstanding writes
                        // are never automatically replayed by the native layer.
                        else if(nativeHome)scheduleHomeReclaim();
                    });
                });
            }catch(Throwable failure){
                android.util.Log.e("mnml","Embedded runtime failed to start ("+failure.getClass().getSimpleName()+")");
                ui.post(()->runtimeConnectFailed(candidate,startupClient,attempt));
            }
        };
        if(BuildConfig.RUNTIME_PILOT)runtimeAdmission.execute(connect);
        else new Thread(connect,"pea-startup").start();
    }
    private static boolean trusted(Uri uri) {
        return uri!=null&&"http".equals(uri.getScheme())&&"127.0.0.1".equals(uri.getHost())&&uri.getPort()==BuildConfig.RUNTIME_PORT&&uri.getUserInfo()==null;
    }
    private static boolean page(Uri uri) {
        if(!trusted(uri))return false;
        String p=uri.getPath();
        return Arrays.asList("/","/settings/","/games/","/games/tetris/","/games/projections/","/games/dice/","/codes/","/nfc/","/media/","/monitor/","/instruments/","/points/","/notes/","/notes/edit/","/notes/search/","/notes/folders/","/notes/settings/","/notes/reminders/","/rss/","/rss/article/","/rss/category/","/rss/settings/","/rss/manage/","/rss/search/","/rss/bookmarks/","/rss/history/").contains(p);
    }
    private boolean onPage(String p) {
        if(web==null||web.getUrl()==null)return false;
        Uri uri=Uri.parse(web.getUrl());
        return trusted(uri)&&p.equals(uri.getPath());
    }
    private static WebResourceResponse blocked(int status,String text) {
        return new WebResourceResponse("text/plain","UTF-8",status,text,Collections.singletonMap("Cache-Control","no-store"),new ByteArrayInputStream(new byte[0]));
    }
    private void openNotificationSettings(){try{startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,getPackageName()));}catch(RuntimeException ignored){}}
    private boolean rssReaderPage(){return ("/rss/".equals(currentPath)||"/rss/category/".equals(currentPath))&&(onPage("/rss/")||onPage("/rss/category/"));}
    private boolean notesReminderPage(){return onPage("/notes/reminders/")||onPage("/notes/edit/");}
    private void refreshReminderSchedule(){new Thread(()->{try{if(BuildConfig.RUNTIME_PILOT){try(RuntimeClient temporary=new RuntimeClient(getApplicationContext())){temporary.reminders();}}else EmbeddedRuntime.prepare(getApplicationContext()).callAttr("deliver_reminders");}catch(Throwable e){AppDiagnostics.warn("Reminder reschedule failed",e);}},"pea-reminders").start();}
    private boolean capturePage(){return onPage("/codes/")||onPage("/media/")||onPage("/notes/edit/")||(meshPrivacy&&onPage("/instruments/")&&meshRadio!=null&&meshRadio.foreground());}
    private boolean validPage(){return web!=null&&web.getUrl()!=null&&page(Uri.parse(web.getUrl()));}
    private void openInitial(){if(web==null)return;runtimeReady=true;String path=pendingPath;pendingPath=null;web.loadUrl(ORIGIN+(path==null?"/":path));}
    // The WebView is restricted to authenticated loopback routes and packaged
    // resources, with a CSP and origin checks on native bridge operations.
    @android.annotation.SuppressLint("SetJavaScriptEnabled")
    private static void enableLocalJavaScript(WebSettings settings){settings.setJavaScriptEnabled(true);}
    private void showStartupError(){if(!isDestroyed()){android.widget.TextView message=new android.widget.TextView(this);message.setText(getString(R.string.runtime_start_error,getString(R.string.app_name)));message.setTextColor(Color.WHITE);message.setPadding(24,48,24,24);setContentView(message);}}
    private String intentPath(Intent i){
        if(i!=null&&NOTES_CAPTURE.equals(i.getAction())){
            try{android.content.pm.ShortcutManager manager=getSystemService(android.content.pm.ShortcutManager.class);if(manager!=null)manager.reportShortcutUsed("quick-note");}catch(RuntimeException ignored){}
            return "/notes/edit/?capture=1";
        }
        if(i!=null&&Intent.ACTION_SEND.equals(i.getAction())&&"text/plain".equals(i.getType())){
            CharSequence shared=i.getCharSequenceExtra(Intent.EXTRA_TEXT);
            if(shared!=null&&shared.length()>0&&shared.length()<=512*1024){
                if(!pendingNotesCapture.isEmpty()){Toast.makeText(this,R.string.capture_pending,Toast.LENGTH_LONG).show();return null;}
                pendingNotesCapture=shared.toString();return "/notes/edit/?capture=1";
            }
            if(shared!=null&&shared.length()>512*1024)Toast.makeText(this,R.string.capture_too_large,Toast.LENGTH_LONG).show();
        }
        Uri uri=i==null?null:i.getData();if(uri==null)return null;
        if("pea-note".equals(uri.getScheme())){
            try{return "/notes/edit/?id="+java.util.UUID.fromString(uri.getSchemeSpecificPart()).toString();}catch(Exception e){return null;}
        }
        if("pea-rss".equals(uri.getScheme())){
            String[] parts=uri.getSchemeSpecificPart().split(":",-1);
            if(parts.length==2&&parts[0].matches("[1-9][0-9]{0,18}")&&parts[1].matches("[0-9a-f]{64}"))
                try{long id=Long.parseLong(parts[0]);return "/rss/article/?id="+id+"&alert="+parts[1];}catch(NumberFormatException ignored){}
        }
        return null;
    }
    @Override protected void onNewIntent(Intent i){
        super.onNewIntent(i);setIntent(i);String path=intentPath(i);
        if(path==null)return;
        if(path.equals("/notes/edit/?capture=1")&&onPage("/notes/edit/")){
            WebView owner=web;
            owner.evaluateJavascript("window.peaNotesOpenCapture ? window.peaNotesOpenCapture() : false",result->{if(owner==web&&!"true".equals(result))openRoute(path);});
        }else openRoute(path);
    }
    private void refreshRssAlerts(){new Thread(()->{try{if(BuildConfig.RUNTIME_PILOT){try(RuntimeClient temporary=new RuntimeClient(getApplicationContext())){temporary.alerts();}}else EmbeddedRuntime.prepare(getApplicationContext()).callAttr("deliver_rss_alerts");}catch(Throwable e){AppDiagnostics.warn("RSS alerts unavailable",e);}},"pea-rss-alerts").start();}
    @Override public void onRequestPermissionsResult(int code,String[] perms,int[] results) {
        super.onRequestPermissionsResult(code,perms,results);
        if(code==NativeCapture.PERMISSION){if(capture!=null)capture.permission(results.length>0&&results[0]==PackageManager.PERMISSION_GRANTED&&onPage("/media/"));return;}
        if(code==MESH_CAPTURE_PERMISSION&&meshHandoff){meshCaptureGranted=results.length>0;for(int result:results)meshCaptureGranted&=result==PackageManager.PERMISSION_GRANTED;meshHandoffResult=true;finishMeshHandoff();return;}
        if(code==28||code==29){if(onPage("/instruments/"))web.evaluateJavascript("window.peaMorsePermission&&window.peaMorsePermission()",null);return;}
        if(code==25){if(onPage("/instruments/"))web.evaluateJavascript("window.peaMeshNotificationPermission&&window.peaMeshNotificationPermission()",null);return;}
        if(code==24){if(onPage("/instruments/"))web.evaluateJavascript("window.peaMeshPermission&&window.peaMeshPermission()",null);return;}
        if(code==23){if(onPage("/instruments/"))web.evaluateJavascript("window.peaMeasurementPermission&&window.peaMeasurementPermission()",null);return;}
        if(code==22){if(onPage("/instruments/"))web.evaluateJavascript("window.peaMeasurementPermission&&window.peaMeasurementPermission()",null);return;}
        if(code==21){if(onPage("/points/")||onPage("/notes/edit/"))web.evaluateJavascript("window.peaPointPermission&&window.peaPointPermission()",null);return;}
        if(code==19||code==20){if(onPage("/instruments/"))web.evaluateJavascript("window.peaMonitorToolPermission&&window.peaMonitorToolPermission()",null);return;}
        if(code==18){if(onPage("/instruments/"))web.evaluateJavascript("window.peaMonitorForeground&&window.peaMonitorForeground();window.peaMonitorToolPermission&&window.peaMonitorToolPermission()",null);return;}
        if(code==15){if(onPage("/rss/settings/"))web.evaluateJavascript("window.peaRssNotificationPermission&&window.peaRssNotificationPermission()",null);refreshRssAlerts();}
        if(code==14&&notesReminderPage()){web.evaluateJavascript("window.peaNotificationPermission&&window.peaNotificationPermission("+AndroidSystem.notificationsAllowed()+")",null);refreshReminderSchedule();}
        if(code==CAMERA&&pendingCamera!=null){
            PermissionRequest request=pendingCamera;pendingCamera=null;
            boolean granted=results.length>0;for(int result:results)granted&=result==PackageManager.PERMISSION_GRANTED;
            if(granted&&capturePage()&&trusted(request.getOrigin()))request.grant(request.getResources());
            else request.deny();
        }
    }
    @Override protected void onActivityResult(int request,int result,Intent data) {
        super.onActivityResult(request,result,data);
        if(request==MESH_ENABLE_BLUETOOTH){
            if(onPage("/instruments/")&&web!=null)web.evaluateJavascript("window.peaMeshBluetoothResult&&window.peaMeshBluetoothResult()",null);
            return;
        }
        if(request==NativeCapture.REQUEST){if(capture!=null)capture.result(result,data);return;}
        Uri uri=result==RESULT_OK&&data!=null?data.getData():null;
        if(uri!=null&&!"content".equals(uri.getScheme()))uri=null;
        if(request==MESH_PICK&&meshHandoff){meshPicked=uri;meshHandoffResult=true;finishMeshHandoff();return;}
        if(request==PICK_IMAGE&&chooser!=null){
            ValueCallback<Uri[]> cb=chooser;chooser=null;cb.onReceiveValue(uri==null?null:new Uri[]{uri});
        } else if(request==NativeExport.REQUEST) {if(export!=null)export.complete(uri);}
        else if(request==SAVE_IMAGE) {
            byte[] png=pendingPng;pendingPng=null;
            if(uri!=null&&png!=null){
                try(OutputStream out=getContentResolver().openOutputStream(uri,"w")){
                    if(out==null)throw new IOException();out.write(png);
                    Toast.makeText(this,"PNG saved",Toast.LENGTH_SHORT).show();
                }catch(IOException|RuntimeException e){Toast.makeText(this,"Unable to save PNG",Toast.LENGTH_SHORT).show();}
            }
        }
    }
    private boolean tetrisPath(){return "/games/tetris/".equals(currentPath)||"/games/projections/".equals(currentPath);}
    private boolean tetrisPage(){return tetrisPath()&&(onPage("/games/tetris/")||onPage("/games/projections/"));}
    private boolean heartAwake;
    private void stopHeart(){
        if(heartCapture!=null)heartCapture.stop();
        if(heartAwake){heartAwake=false;if(notesAwake==0)getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);}
    }
    private void clearNotesAwake(){
        notesAwake=0;
        getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
    private final class Bridge {
        private final WebView owner;
        Bridge(WebView owner){this.owner=owner;}
        @JavascriptInterface public void notesKeyboard(boolean show){runOnUiThread(()->{
            if(owner!=web||!resumed||!onPage("/notes/edit/"))return;
            android.view.inputmethod.InputMethodManager ime=getSystemService(android.view.inputmethod.InputMethodManager.class);
            if(ime==null)return;
            if(show){owner.requestFocus();ime.showSoftInput(owner,android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT);}
            else ime.hideSoftInputFromWindow(owner.getWindowToken(),0);
        });}
        @JavascriptInterface public void notesHaptic(){runOnUiThread(()->{if(owner==web&&resumed&&onPage("/notes/edit/"))owner.performHapticFeedback(android.view.HapticFeedbackConstants.CLOCK_TICK);});}
        @JavascriptInterface public String notesCaptureText(){return owner==web&&"/notes/edit/".equals(currentPath)?pendingNotesCapture:"";}
        @JavascriptInterface public void notesCaptureConsumed(){runOnUiThread(()->{if(owner==web&&onPage("/notes/edit/")){pendingNotesCapture="";Intent i=getIntent();if(i!=null&&(Intent.ACTION_SEND.equals(i.getAction())||NOTES_CAPTURE.equals(i.getAction()))){i.removeExtra(Intent.EXTRA_TEXT);i.setAction(Intent.ACTION_MAIN);}}});}


        @JavascriptInterface public void rssPlayStream(long id,String key,String license,int token){
            runOnUiThread(()->{
                if(!resumed||!onPage("/rss/article/")||id<=0||key==null||!key.matches("[a-f0-9]{32}")||license==null||license.length()>2048)return;
                String page=web.getUrl();
                if(!String.valueOf(id).equals(Uri.parse(page).getQueryParameter("id")))return;
                stopRssStream();long generation=rssStreamEpoch;
                RuntimeClient streamClient=remoteRuntime;
                new Thread(()->{
                    JSONObject info=null;
                    try{info=new JSONObject(BuildConfig.RUNTIME_PILOT?streamClient.stream(id,key):Python.getInstance().getModule("apps.rss.backend").callAttr("stream_info",id,key).toString());}catch(Exception ignored){}
                    final JSONObject result=info;
                    ui.post(()->{
                        if(!resumed||generation!=rssStreamEpoch||!onPage("/rss/article/")||!page.equals(web.getUrl()))return;
                        String error="";
                        try{
                            if(result==null)throw new IOException();
                            rssStream.start(result.getString("url"),result.getString("kind"),license,result.optString("label"),dialogBackground,dialogForeground,dialogAccent,"it".equals(currentLanguage),()->{});
                        }catch(Exception e){stopRssStream();error="Stream unavailable";}
                        web.evaluateJavascript("window.peaRssStreamResult&&window.peaRssStreamResult("+token+","+JSONObject.quote(error)+")",null);
                    });
                },"mnml-rss-stream").start();
            });
        }

        @JavascriptInterface public void setNotesAwake(String kind,boolean enabled){runOnUiThread(()->{
            int bit="recording".equals(kind)?1:"transcription".equals(kind)?2:0;
            if(bit==0||!"/notes/edit/".equals(currentPath))return;
            if(enabled&&resumed&&onPage("/notes/edit/"))notesAwake|=bit;
            else notesAwake&=~bit;
            if(notesAwake!=0)getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else clearNotesAwake();
        });}
        @JavascriptInterface public void setMonitorSensors(boolean enabled,int token){runOnUiThread(()->{
            if(monitorSensors==null||!"/instruments/".equals(currentPath))return;
            monitorSensors.stop();monitorInstruments.stop();stopHeart();
            if(!enabled||!resumed||!onPage("/instruments/"))return;
            monitorSensors.start(json->{
                if(!resumed||!onPage("/instruments/")){monitorSensors.stop();return;}
                web.evaluateJavascript("window.peaMonitorSensors&&window.peaMonitorSensors("+token+","+json+")",null);
            });
        });}
        @JavascriptInterface public void selectMonitorSensor(int id,boolean enabled){runOnUiThread(()->{
            if(resumed&&onPage("/instruments/")&&monitorSensors!=null)monitorSensors.select(id,enabled);
        });}
        @JavascriptInterface public boolean monitorToolAllowed(String tool){
            return "/instruments/".equals(currentPath)&&("gps".equals(tool)||"sound".equals(tool)||"spectrum".equals(tool))&&monitorInstruments.allowed(tool);
        }
        @JavascriptInterface public void requestMonitorToolPermission(String tool){runOnUiThread(()->{
            if(!resumed||!onPage("/instruments/")||!("gps".equals(tool)||"sound".equals(tool)||"spectrum".equals(tool))||monitorInstruments.allowed(tool))return;
            boolean gps="gps".equals(tool);String permission=gps?Manifest.permission.ACCESS_FINE_LOCATION:Manifest.permission.RECORD_AUDIO;
            String key="monitorToolPermission-"+tool;
            if(getPreferences(MODE_PRIVATE).getBoolean(key,false)&&!shouldShowRequestPermissionRationale(permission)){
                try{startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())));}catch(RuntimeException ignored){}
            }else{
                getPreferences(MODE_PRIVATE).edit().putBoolean(key,true).apply();
                requestPermissions(gps?new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION}:new String[]{permission},gps?19:20);
            }
        });}
        @JavascriptInterface public void setMonitorTool(String tool,int token){runOnUiThread(()->{
            if(!"/instruments/".equals(currentPath)||monitorSensors==null||monitorInstruments==null)return;
            monitorSensors.stop();monitorInstruments.stop();measurementCamera.stop();stopHeart();
            if(!resumed||!onPage("/instruments/")||tool==null||tool.isEmpty())return;
            if("gps".equals(tool)||"sound".equals(tool)||"spectrum".equals(tool)){
                monitorInstruments.start(tool,data->{
                    if(!resumed||!onPage("/instruments/")){monitorInstruments.stop();return;}
                    web.evaluateJavascript("window.peaMonitorTool&&window.peaMonitorTool("+token+","+data.toString()+")",null);
                });
                if("gps".equals(tool)||"sound".equals(tool)){
                    int gravity=monitorSensors.firstAvailable(android.hardware.Sensor.TYPE_GRAVITY,android.hardware.Sensor.TYPE_ACCELEROMETER);
                    if(gravity>=0)monitorSensors.start(json->{
                        if(!resumed||!onPage("/instruments/")){monitorSensors.stop();return;}
                        int rotation=getWindowManager().getDefaultDisplay().getRotation();
                        web.evaluateJavascript("window.peaInstrumentPose&&window.peaInstrumentPose("+token+","+json+","+rotation+")",null);
                    },new int[]{gravity},false,false);
                }
                return;
            }
            int[] types;
            switch(tool){
                case "compass":{
                    int rotation=monitorSensors.firstAvailable(android.hardware.Sensor.TYPE_ROTATION_VECTOR,android.hardware.Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR);
                    types=rotation>=0?new int[]{rotation}:new int[]{monitorSensors.firstAvailable(android.hardware.Sensor.TYPE_GRAVITY,android.hardware.Sensor.TYPE_ACCELEROMETER),android.hardware.Sensor.TYPE_MAGNETIC_FIELD};break;
                }
                case "magnetic":{
                    int absolute=monitorSensors.firstAvailable(android.hardware.Sensor.TYPE_ROTATION_VECTOR,android.hardware.Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR);
                    types=new int[]{android.hardware.Sensor.TYPE_MAGNETIC_FIELD,absolute,android.hardware.Sensor.TYPE_GAME_ROTATION_VECTOR};break;
                }
                case "magnetic_ac":
                case "magnetic_finder":types=new int[]{android.hardware.Sensor.TYPE_MAGNETIC_FIELD};break;
                case "level_absolute":types=new int[]{monitorSensors.firstAvailable(android.hardware.Sensor.TYPE_GRAVITY,android.hardware.Sensor.TYPE_ACCELEROMETER)};break;
                case "level":types=new int[]{monitorSensors.firstAvailable(android.hardware.Sensor.TYPE_GRAVITY,android.hardware.Sensor.TYPE_ACCELEROMETER),android.hardware.Sensor.TYPE_GYROSCOPE};break;
                case "orientation":types=new int[]{monitorSensors.firstAvailable(android.hardware.Sensor.TYPE_ROTATION_VECTOR,android.hardware.Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR,android.hardware.Sensor.TYPE_GAME_ROTATION_VECTOR)};break;
                case "altitude":types=new int[]{android.hardware.Sensor.TYPE_PRESSURE};break;
                case "vibration":types=new int[]{android.hardware.Sensor.TYPE_LINEAR_ACCELERATION};break;
                case "motion_acceleration":types=new int[]{android.hardware.Sensor.TYPE_ACCELEROMETER,android.hardware.Sensor.TYPE_LINEAR_ACCELERATION};break;
                case "motion_rotation":types=new int[]{android.hardware.Sensor.TYPE_GYROSCOPE,android.hardware.Sensor.TYPE_GYROSCOPE_UNCALIBRATED};break;
                case "motion":types=new int[]{android.hardware.Sensor.TYPE_ACCELEROMETER,android.hardware.Sensor.TYPE_LINEAR_ACCELERATION,android.hardware.Sensor.TYPE_GYROSCOPE,android.hardware.Sensor.TYPE_GYROSCOPE_UNCALIBRATED};break;
                case "environment_light":types=new int[]{android.hardware.Sensor.TYPE_LIGHT};break;
                case "environment_proximity":types=new int[]{android.hardware.Sensor.TYPE_PROXIMITY};break;
                case "environment_temperature":types=new int[]{android.hardware.Sensor.TYPE_AMBIENT_TEMPERATURE};break;
                case "environment_humidity":types=new int[]{android.hardware.Sensor.TYPE_RELATIVE_HUMIDITY};break;
                case "environment":types=new int[]{android.hardware.Sensor.TYPE_LIGHT,android.hardware.Sensor.TYPE_PROXIMITY,android.hardware.Sensor.TYPE_AMBIENT_TEMPERATURE,android.hardware.Sensor.TYPE_RELATIVE_HUMIDITY};break;
                case "activity":types=new int[]{android.hardware.Sensor.TYPE_STEP_COUNTER,android.hardware.Sensor.TYPE_STEP_DETECTOR,android.hardware.Sensor.TYPE_SIGNIFICANT_MOTION};break;
                default:return;
            }
            if("magnetic".equals(tool)||"magnetic_finder".equals(tool)||"magnetic_ac".equals(tool)||"motion_rotation".equals(tool)||"altitude".equals(tool)||tool.startsWith("environment_")||"activity".equals(tool)){
                int gravity=monitorSensors.firstAvailable(android.hardware.Sensor.TYPE_GRAVITY,android.hardware.Sensor.TYPE_ACCELEROMETER);
                if(gravity>=0&&!java.util.Arrays.stream(types).anyMatch(t->t==gravity)){
                    types=java.util.Arrays.copyOf(types,types.length+1);types[types.length-1]=gravity;
                }
            }
            monitorSensors.start(json->{
                if(!resumed||!onPage("/instruments/")){monitorSensors.stop();return;}
                int rotation=getWindowManager().getDefaultDisplay().getRotation();
                web.evaluateJavascript("window.peaMonitorToolSensors&&window.peaMonitorToolSensors("+token+","+json+","+rotation+")",null);
            },types,"vibration".equals(tool),"magnetic_ac".equals(tool));
        });}
        @JavascriptInterface public void setHeartSession(int duration,int token){runOnUiThread(()->{
            if(!"/instruments/".equals(currentPath))return;
            stopHeart();
            if(!resumed||!onPage("/instruments/")||(duration!=30&&duration!=60&&duration!=120))return;
            monitorSensors.stop();monitorInstruments.stop();measurementCamera.stop();
            heartAwake=true;getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            heartCapture.start(duration,data->{
                if(!resumed||!onPage("/instruments/")){stopHeart();if(meshRadio!=null)meshRadio.stop();return;}
                if(data.optBoolean("done")){heartAwake=false;if(notesAwake==0)getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);}
                web.evaluateJavascript("window.peaHeartUpdate&&window.peaHeartUpdate("+token+","+data+")",null);
            });
        });}
        @JavascriptInterface public boolean morseAvailable(boolean receive,boolean sound){return sound?morseAudio!=null&&morseAudio.available(receive):morse!=null&&morse.available(!receive);}
        @JavascriptInterface public boolean morseAllowed(boolean receive,boolean sound){return sound?(!receive||checkSelfPermission(Manifest.permission.RECORD_AUDIO)==PackageManager.PERMISSION_GRANTED):checkSelfPermission(Manifest.permission.CAMERA)==PackageManager.PERMISSION_GRANTED;}
        @JavascriptInterface public void morsePermission(boolean receive,boolean sound){runOnUiThread(()->{
            if(resumed&&onPage("/instruments/")&&!morseAllowed(receive,sound))requestPermissions(new String[]{sound?Manifest.permission.RECORD_AUDIO:Manifest.permission.CAMERA},sound?29:28);
        });}
        @JavascriptInterface public void morseStop(){runOnUiThread(()->stopMorse());}
        @JavascriptInterface public void morseStart(int token,boolean receive,String text,boolean sound,int hz){runOnUiThread(()->{
            if(!resumed||!onPage("/instruments/")||!morseAllowed(receive,sound))return;
            stopMorse();monitorSensors.stop();monitorInstruments.stop();measurementCamera.stop();stopHeart();
            morseAwake=true;getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            MorseLight.Callback cb=data->{
                if(!resumed||!onPage("/instruments/")){stopMorse();return;}
                web.evaluateJavascript("window.peaMorseUpdate&&window.peaMorseUpdate("+token+","+data+")",null);
                if(data.optBoolean("done"))stopMorse();
            };
            if(sound)morseAudio.start(text,receive,MorseTone.validHz(hz)?hz:MorseTone.HZ,cb);else morse.start(text,receive,cb);
        });}
        @JavascriptInterface public boolean meshAllowed(){return "/instruments/".equals(currentPath)&&meshRadio!=null&&meshRadio.allowed();}
        @JavascriptInterface public String meshBluetoothState(){
            return owner==web&&"/instruments/".equals(currentPath)&&meshRadio!=null?meshRadio.bluetoothState():"unavailable";
        }
        @JavascriptInterface public void requestMeshBluetooth(){runOnUiThread(()->{
            if(owner!=web||!resumed||!onPage("/instruments/")||meshRadio==null)return;
            if("off".equals(meshRadio.bluetoothState())&&(android.os.Build.VERSION.SDK_INT<31||checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)==PackageManager.PERMISSION_GRANTED)){
                try{startActivityForResult(new Intent(android.bluetooth.BluetoothAdapter.ACTION_REQUEST_ENABLE),MESH_ENABLE_BLUETOOTH);return;}
                catch(SecurityException denied){}catch(RuntimeException ignored){}
            }
            web.evaluateJavascript("window.peaMeshBluetoothResult&&window.peaMeshBluetoothResult()",null);
        });}
        @JavascriptInterface public void requestMeshPermission(){runOnUiThread(()->{
            if(resumed&&onPage("/instruments/")&&meshRadio!=null&&!meshRadio.allowed())requestPermissions(meshRadio.permissions(),24);
        });}
        @JavascriptInterface public boolean meshNotificationsAllowed(){return MainActivity.this.meshNotificationsAllowed();}
        @JavascriptInterface public void requestMeshNotifications(){runOnUiThread(()->{
            if(!resumed||!onPage("/instruments/")||MainActivity.this.meshNotificationsAllowed())return;
            if(android.os.Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED)
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},25);
            else try{startActivity(new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS).putExtra(android.provider.Settings.EXTRA_APP_PACKAGE,getPackageName()));}catch(RuntimeException ignored){}
        });}
        @JavascriptInterface public void meshVisibleRoom(String room){runOnUiThread(()->{
            if(onPage("/instruments/"))meshVisibleRoom=room!=null&&room.matches("dm:[a-f0-9]{40}")?room:"";
        });}
        @JavascriptInterface public void meshClearNotification(){runOnUiThread(()->{if(onPage("/instruments/"))clearMeshNotification();});}
        @JavascriptInterface public void meshPrivacy(boolean enabled){runOnUiThread(()->{
            if(onPage("/instruments/"))setMeshPrivacy(enabled);
        });}
        @JavascriptInterface public void meshPrepare(int token){runOnUiThread(()->{
            if(!resumed||!onPage("/instruments/")||meshRadio==null)return;
            monitorSensors.stop();monitorInstruments.stop();measurementCamera.stop();stopHeart();stop(false);setMeshPrivacy(true);
            meshRadio.prepare(data->{
                if(!resumed||!onPage("/instruments/")){if(!meshHandoffValid()){meshRadio.stop();stop(false);}return;}
                if(data.optBoolean("done")){stop(false);clearMeshNotification();meshVisibleRoom="";}
                String room=data.optString("room");
                if(data.has("id")&&!data.optBoolean("own")&&room.matches("dm:[a-f0-9]{40}")&&!room.equals(meshVisibleRoom))notifyMeshDirect();
                web.evaluateJavascript("window.peaMeshUpdate&&window.peaMeshUpdate("+token+","+data+")",null);
            });
        });}
        @JavascriptInterface public void meshTrustTap(String fingerprint,String room){runOnUiThread(()->{
            if(resumed&&onPage("/instruments/")&&meshRadio!=null)meshRadio.trustTap(fingerprint,room);
        });}
        @JavascriptInterface public void meshCreateGroup(String selected){runOnUiThread(()->{
            if(resumed&&onPage("/instruments/")&&meshRadio!=null)meshRadio.createGroup(selected);
        });}
        @JavascriptInterface public void meshAcceptInvitation(String id){runOnUiThread(()->{
            if(resumed&&onPage("/instruments/")&&meshRadio!=null)meshRadio.acceptInvitation(id);
        });}
        @JavascriptInterface public void meshDeclineInvitation(String id){runOnUiThread(()->{
            if(resumed&&onPage("/instruments/")&&meshRadio!=null)meshRadio.declineInvitation(id);
        });}
        @JavascriptInterface public void meshLeaveGroup(String id){runOnUiThread(()->{
            if(resumed&&onPage("/instruments/")&&meshRadio!=null)meshRadio.leaveGroup(id);
        });}
        @JavascriptInterface public void meshRemoveContact(String fingerprint){runOnUiThread(()->{
            if(resumed&&onPage("/instruments/")&&meshRadio!=null)meshRadio.removeContact(fingerprint);
        });}
        @JavascriptInterface public void meshStart(){runOnUiThread(()->{
            if(resumed&&onPage("/instruments/")&&meshRadio!=null){stop(false);meshRadio.start();}
        });}
        @JavascriptInterface public void meshStop(){runOnUiThread(()->{
            if(onPage("/instruments/")&&meshRadio!=null){meshHandoff=false;meshHandoffEpoch++;meshPicked=null;meshRadio.stop();stop(false);clearMeshNotification();meshVisibleRoom="";}
        });}
        @JavascriptInterface public void meshNfc(String mode,String type,String recipient,int token,int request){runOnUiThread(()->{
            if(resumed&&onPage("/instruments/")&&meshRadio!=null)startMeshNfc(mode,type,recipient,token,request);
        });}
        @JavascriptInterface public void meshSend(String message,String recipient,String reply,String mime,String media){runOnUiThread(()->{
            if(resumed&&onPage("/instruments/")&&meshRadio!=null)meshRadio.send(message,recipient,reply,mime,media);
        });}
        @JavascriptInterface public void meshDeleteForMe(String id,String room){runOnUiThread(()->{
            if(resumed&&onPage("/instruments/")&&meshRadio!=null)meshRadio.deleteForMe(id,room);
        });}
        @JavascriptInterface public void meshPick(String kind,int token){runOnUiThread(()->{
            if(!resumed||!onPage("/instruments/")||!meshPrivacy||meshHandoff||!meshRadio.pickerAllowed()||!Arrays.asList("image","audio","video").contains(kind)){web.evaluateJavascript("window.peaMeshAttachment&&window.peaMeshAttachment("+token+",'','','Attachment unavailable')",null);return;}
            beginMeshHandoff(token,"pick:"+kind);
            try{startActivityForResult(new Intent(Intent.ACTION_GET_CONTENT).setType(kind+"/*").addCategory(Intent.CATEGORY_OPENABLE),MESH_PICK);}
            catch(RuntimeException e){meshHandoffResult=true;finishMeshHandoff();}
        });}
        @JavascriptInterface public void meshCapture(String kind,int token){runOnUiThread(()->{
            if(!resumed||!onPage("/instruments/")||!meshPrivacy||meshHandoff||!meshRadio.pickerAllowed()||!"voice".equals(kind)){web.evaluateJavascript("window.peaMeshCaptureReady&&window.peaMeshCaptureReady("+token+","+JSONObject.quote(kind)+",false)",null);return;}
            String[] perms={Manifest.permission.RECORD_AUDIO};
            ArrayList<String> missing=new ArrayList<>();for(String p:perms)if(checkSelfPermission(p)!=PackageManager.PERMISSION_GRANTED)missing.add(p);
            if(missing.isEmpty()){web.evaluateJavascript("window.peaMeshCaptureReady&&window.peaMeshCaptureReady("+token+","+JSONObject.quote(kind)+",true)",null);return;}
            beginMeshHandoff(token,kind);
            requestPermissions(missing.toArray(new String[0]),MESH_CAPTURE_PERMISSION);
        });}

        @JavascriptInterface public boolean opticalAllowed(){return "/instruments/".equals(currentPath)&&measurementCamera.allowed();}
        @JavascriptInterface public void requestOpticalPermission(){runOnUiThread(()->{
            if(resumed&&onPage("/instruments/")&&!measurementCamera.allowed())requestPermissions(new String[]{Manifest.permission.CAMERA},23);
        });}
        @JavascriptInterface public void setOpticalSession(String kind,int token){runOnUiThread(()->{
            if(!"/instruments/".equals(currentPath))return;
            measurementCamera.stop();monitorSensors.stop();monitorInstruments.stop();stopHeart();
            if(!resumed||!onPage("/instruments/")||!("pulse".equals(kind)||"dipole".equals(kind)))return;
            MeasurementCamera.Callback update=data->{
                if(!resumed||!onPage("/instruments/")){measurementCamera.stop();return;}
                web.evaluateJavascript(("dipole".equals(kind)?"window.peaDipoleUpdate&&window.peaDipoleUpdate(":"window.peaOpticalUpdate&&window.peaOpticalUpdate(")+token+","+data+")",null);
            };
            if("dipole".equals(kind))measurementCamera.startMagnetic(update);else measurementCamera.start(update);
        });}
        @JavascriptInterface public boolean acousticAllowed(){return "/instruments/".equals(currentPath)&&monitorInstruments.allowed("sound");}
        @JavascriptInterface public void requestAcousticPermission(){runOnUiThread(()->{
            if(resumed&&onPage("/instruments/")&&!monitorInstruments.allowed("sound"))requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO},22);
        });}
        @JavascriptInterface public void setAcousticSession(String kind,int token){runOnUiThread(()->{
            if(!"/instruments/".equals(currentPath))return;
            measurementCamera.stop();monitorSensors.stop();monitorInstruments.stop();stopHeart();
            if(!resumed||!onPage("/instruments/")||!("room".equals(kind)||"voice".equals(kind)||"pitch".equals(kind)||"pcg".equals(kind)))return;
            if("pcg".equals(kind)){heartAwake=true;getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);}
            monitorInstruments.start(kind,data->{
                if(!resumed||!onPage("/instruments/")){monitorInstruments.stop();return;}
                if("pcg".equals(kind)&&(data.optBoolean("done")||"Permission required".equals(data.optString("state"))||"Microphone unavailable".equals(data.optString("state"))||"Microphone interrupted".equals(data.optString("state")))){
                    heartAwake=false;if(notesAwake==0)getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                }
                web.evaluateJavascript("window.peaAcousticUpdate&&window.peaAcousticUpdate("+token+","+data+")",null);
            });
        });}
        @JavascriptInterface public void finishAcousticSession(){runOnUiThread(()->{if(resumed&&onPage("/instruments/"))monitorInstruments.finishAcoustic();});}
        @JavascriptInterface public boolean pointsAllowed(){return ("/points/".equals(currentPath)||"/notes/edit/".equals(currentPath))&&monitorInstruments.allowed("gps");}
        @JavascriptInterface public void requestPointsPermission(){runOnUiThread(()->{
            if(resumed&&(onPage("/points/")||onPage("/notes/edit/"))&&!monitorInstruments.allowed("gps"))
                requestPermissions(new String[]{Manifest.permission.ACCESS_FINE_LOCATION,Manifest.permission.ACCESS_COARSE_LOCATION},21);
        });}
        @JavascriptInterface public void setPointSession(String kind,int token,double latitude,double longitude){runOnUiThread(()->{
            if(!("/points/".equals(currentPath)||"/notes/edit/".equals(currentPath)))return;
            monitorSensors.stop();monitorInstruments.stop();
            if(!resumed||!(onPage("/points/")||onPage("/notes/edit/"))||!("save".equals(kind)||"guide".equals(kind)))return;
            final boolean guide="guide".equals(kind);
            if(!Double.isFinite(latitude)||!Double.isFinite(longitude)||Math.abs(latitude)>90||Math.abs(longitude)>180)return;
            android.location.Location target=new android.location.Location("point");target.setLatitude(latitude);target.setLongitude(longitude);
            monitorInstruments.startPoint(guide,data->{
                if(!resumed||!(onPage("/points/")||onPage("/notes/edit/"))){monitorSensors.stop();monitorInstruments.stop();return;}
                if(guide&&"Fix".equals(data.optString("state"))){
                    android.location.Location here=new android.location.Location("gps");here.setLatitude(data.optDouble("latitude"));here.setLongitude(data.optDouble("longitude"));
                    MonitorInstruments.put(data,"distance",here.distanceTo(target));MonitorInstruments.put(data,"bearingTrue",here.bearingTo(target));
                    android.hardware.GeomagneticField field=new android.hardware.GeomagneticField((float)here.getLatitude(),(float)here.getLongitude(),(float)data.optDouble("altitude",0),System.currentTimeMillis());
                    MonitorInstruments.put(data,"declination",field.getDeclination());
                }
                web.evaluateJavascript("window.peaPointFix&&window.peaPointFix("+token+","+data+")",null);
            });
            if(guide&&monitorInstruments.allowed("gps")){
                // Keep a gravity/magnetometer fallback available when the
                // fused heading exists but has low accuracy or missing samples.
                int[] types=new int[]{monitorSensors.firstAvailable(android.hardware.Sensor.TYPE_ROTATION_VECTOR,android.hardware.Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR),monitorSensors.firstAvailable(android.hardware.Sensor.TYPE_GRAVITY,android.hardware.Sensor.TYPE_ACCELEROMETER),android.hardware.Sensor.TYPE_MAGNETIC_FIELD};
                monitorSensors.start(json->{
                    if(!resumed||!(onPage("/points/")||onPage("/notes/edit/"))){monitorSensors.stop();monitorInstruments.stop();return;}
                    web.evaluateJavascript("window.peaPointHeading&&window.peaPointHeading("+token+","+json+","+getWindowManager().getDefaultDisplay().getRotation()+")",null);
                },types,false);
            }
        });}
        @JavascriptInterface public boolean monitorActivityAllowed(){return "/instruments/".equals(currentPath)&&checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION)==PackageManager.PERMISSION_GRANTED;}
        @JavascriptInterface public void requestMonitorActivity(){runOnUiThread(()->{
            if(!resumed||!onPage("/instruments/")||checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION)==PackageManager.PERMISSION_GRANTED)return;
            boolean asked=getPreferences(MODE_PRIVATE).getBoolean("monitorActivityRequested",false);
            if(asked&&!shouldShowRequestPermissionRationale(Manifest.permission.ACTIVITY_RECOGNITION)){
                try{startActivity(new Intent(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,Uri.parse("package:"+getPackageName())));}catch(RuntimeException ignored){}
            }else{
                getPreferences(MODE_PRIVATE).edit().putBoolean("monitorActivityRequested",true).apply();
                requestPermissions(new String[]{Manifest.permission.ACTIVITY_RECOGNITION},18);
            }
        });}
        @JavascriptInterface public boolean diceShakeAvailable(){return "/games/dice/".equals(currentPath)&&diceShake!=null&&diceShake.available();}
        @JavascriptInterface public void setDiceShake(boolean enabled,int token){runOnUiThread(()->{
            if(diceShake==null||!"/games/dice/".equals(currentPath))return;
            diceShake.stop();
            if(!enabled||!resumed||!onPage("/games/dice/"))return;
            boolean ok=diceShake.start((strength,x,y,z)->{
                if(!resumed||!onPage("/games/dice/")){diceShake.stop();return;}
                web.evaluateJavascript("window.peaDiceShake&&window.peaDiceShake("+token+","+strength+","+x+","+y+","+z+")",null);
            });
            if(!ok&&onPage("/games/dice/"))web.evaluateJavascript("window.peaDiceShakeUnavailable&&window.peaDiceShakeUnavailable("+token+")",null);
        });}
        @JavascriptInterface public void setRssShake(boolean enabled,int token){runOnUiThread(()->{
            if(diceShake==null||!rssReaderPage())return;
            diceShake.stop();
            if(!enabled||!resumed)return;
            diceShake.start((strength,x,y,z)->{
                if(!resumed||!rssReaderPage()){diceShake.stop();return;}
                web.evaluateJavascript("window.peaRssShake&&window.peaRssShake("+token+","+strength+")",null);
            });
        });}
        @JavascriptInterface public void setDiceTilt(boolean enabled,int token,boolean absolute){runOnUiThread(()->{
            if(tetrisTilt==null||!"/games/dice/".equals(currentPath))return;
            tetrisTilt.stop();
            if(!enabled||!resumed||!onPage("/games/dice/"))return;
            tetrisTilt.start((roll,pitch)->{
                if(!resumed||!onPage("/games/dice/")){tetrisTilt.stop();return;}
                web.evaluateJavascript("window.peaDiceTilt&&window.peaDiceTilt("+token+","+roll+","+pitch+")",null);
            },absolute);
        });}
        @JavascriptInterface public void setCardTilt(boolean enabled,int token){runOnUiThread(()->{
            if(owner!=web||tetrisTilt==null||!onPage("/codes/"))return;
            tetrisTilt.stop();
            if(!enabled||!resumed)return;
            tetrisTilt.startPose((x,y,z)->{
                if(owner!=web||!resumed||!onPage("/codes/")){tetrisTilt.stop();return;}
                owner.evaluateJavascript("window.peaCardTilt&&window.peaCardTilt("+token+","+x+","+y+","+z+")",null);
            });
        });}
        @JavascriptInterface public boolean tetrisTiltAvailable(){return tetrisPath()&&tetrisTilt!=null&&tetrisTilt.available();}
        @JavascriptInterface public void setTetrisTilt(boolean enabled,int token){runOnUiThread(()->{
            if(tetrisTilt==null)return;
            tetrisTilt.stop();
            if(!enabled||!resumed||!tetrisPage())return;
            boolean ok=tetrisTilt.start((roll,pitch)->{
                if(!resumed||!tetrisPage()){tetrisTilt.stop();return;}
                web.evaluateJavascript("window.peaTetrisTilt&&window.peaTetrisTilt("+token+","+roll+","+pitch+")",null);
            });
            if(!ok&&tetrisPage())web.evaluateJavascript("window.peaTetrisTiltUnavailable&&window.peaTetrisTiltUnavailable("+token+")",null);
        });}
        @JavascriptInterface public boolean armMediaCapture(String kind,long bytes,int seconds){if(!"/media/".equals(currentPath)||(!"image".equals(kind)&&!"video".equals(kind)))return false;captureBytes=bytes;captureSeconds=seconds;captureUntil=android.os.SystemClock.elapsedRealtime()+5000;armedCapture=kind;return true;}
        @JavascriptInterface public void releaseMediaCapture(String name){runOnUiThread(()->{if(capture!=null&&CaptureProvider.validName(name))capture.release(name);});}
        @JavascriptInterface public String launcherSession(){return owner==web?launcherSession:"";}
        @JavascriptInterface public void launcherSessionRestored(){
            runOnUiThread(()->{if(owner!=web||!validPage())return;launcherSession="";sessionRestorePending=false;});
        }
        @JavascriptInterface public String launcherTheme(){return nativeLauncher==null?"":nativeLauncher.pendingTheme();}
        @JavascriptInterface public void setLauncherAppearance(String raw,String theme,String language){
            runOnUiThread(()->{if(!onPage("/")&&!onPage("/settings/"))return;
                if(nativeHome&&!nativeLauncher.pendingTheme().isEmpty())return;
                nativeLauncher.sync(raw,theme,language);
                if(launcherPageReady&&onPage("/")&&!nativeHome)showNativeHome();
            });
        }
        @JavascriptInterface public void setTheme(String theme,String background,boolean light,String accent,String language){runOnUiThread(()->{if(!validPage())return;if(nativeHome&&!nativeLauncher.pendingTheme().isEmpty())return;nativeLauncher.syncTheme(theme,language);
            if(nativeHome){return;}currentTheme=light?"light":"dark";currentLanguage="it".equals(language)?"it":"en";
            int color=hexColor(background,light?0xfff5f5f5:0xff111111);
            dialogBackground=color;dialogForeground=light?Color.BLACK:Color.WHITE;
            dialogAccent=hexColor(accent,dialogForeground);
            if(contrastRatio(dialogAccent,dialogBackground)<4.5)dialogAccent=dialogForeground;
            web.setBackgroundColor(color);android.view.View root=(android.view.View)web.getParent();if(root!=null)root.setBackgroundColor(color);if(android.os.Build.VERSION.SDK_INT>=30){android.view.WindowInsetsController controller=getWindow().getInsetsController();if(controller==null)return;int mask=android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS|android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;controller.setSystemBarsAppearance(light?mask:0,mask);}}); }
        @JavascriptInterface public String beginExport(String name,String mime,long size){return export!=null&&validExportPage()?export.begin(name,mime,size):"";}
        @JavascriptInterface public boolean appendExport(String token,String chunk){return export!=null&&validExportPage()&&export.append(token,chunk);}
        @JavascriptInterface public boolean finishExport(String token){return export!=null&&validExportPage()&&export.finish(token);}
        @JavascriptInterface public void cancelExport(String token){if(export!=null)export.cancel(token);}
        @JavascriptInterface public boolean notificationsReady(){return AndroidSystem.notificationsAllowed();}
        @JavascriptInterface public boolean rssNotificationsReady(){return AndroidSystem.rssNotificationsAllowed();}
        @JavascriptInterface public void requestRssNotifications(){runOnUiThread(()->{
            if(!resumed||!onPage("/rss/settings/"))return;
            if(android.os.Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){
                boolean asked=getPreferences(MODE_PRIVATE).getBoolean("rssNotificationsRequested",false);
                if(asked&&!shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))openNotificationSettings();
                else{getPreferences(MODE_PRIVATE).edit().putBoolean("rssNotificationsRequested",true).apply();requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},15);}
            }else if(!AndroidSystem.rssNotificationsAllowed())openNotificationSettings();
            else refreshRssAlerts();
        });}
        @JavascriptInterface public boolean exactAlarmsReady(){return AndroidSystem.exactAlarmsAllowed();}
        @JavascriptInterface public void requestExactAlarms(){runOnUiThread(()->{if(resumed&&notesReminderPage()&&android.os.Build.VERSION.SDK_INT>=31&&!AndroidSystem.exactAlarmsAllowed())try{startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,Uri.parse("package:"+getPackageName())));}catch(RuntimeException ignored){}});}
        @JavascriptInterface public void requestNotifications(){runOnUiThread(()->{
            if(!resumed||!notesReminderPage())return;
            if(android.os.Build.VERSION.SDK_INT>=33&&checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)!=PackageManager.PERMISSION_GRANTED){
                requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS},14);
            }else if(!AndroidSystem.notificationsAllowed())openNotificationSettings();
            else refreshReminderSchedule();
        });}
        @JavascriptInterface public void notificationSettings(){runOnUiThread(()->{if(resumed&&notesReminderPage())openNotificationSettings();});}
        @JavascriptInterface public void readNfc(boolean continuous,boolean identifyOnly){runOnUiThread(()->{if(resumed&&onPage("/nfc/"))startRead(continuous,identifyOnly);});}
        @JavascriptInterface public void writeNfc(String format,String text,String title,boolean replace,boolean initialize){runOnUiThread(()->{
            if(resumed&&onPage("/nfc/"))startWrite(format,text,title,replace,initialize);
        });}
        @JavascriptInterface public String ndefDescribe(String data){return "/nfc/".equals(currentPath)?NdefWorkspace.response(()->NdefWorkspace.describe(NdefWorkspace.decode(data))):NdefWorkspace.error("NFC screen unavailable.");}
        @JavascriptInterface public String ndefEncode(String format,String text,String title){return "/nfc/".equals(currentPath)?NdefWorkspace.response(()->NdefWorkspace.describe(new NdefMessage(NdefFormats.encodeForWrite(format,text,title)))):NdefWorkspace.error("NFC screen unavailable.");}
        @JavascriptInterface public String ndefCombine(String records){return "/nfc/".equals(currentPath)?NdefWorkspace.response(()->NdefWorkspace.combine(records)):NdefWorkspace.error("NFC screen unavailable.");}
        @JavascriptInterface public void writeNdef(String data,boolean replace,boolean initialize){runOnUiThread(()->{
            if(!resumed||!onPage("/nfc/"))return;
            try{startWriteMessage(NdefWorkspace.decode(data),replace,initialize);}
            catch(Exception e){stop(false);event("idle","Invalid NDEF message.");}
        });}
        @JavascriptInterface public void emulateNdef(String data){runOnUiThread(()->{
            if(!resumed||!onPage("/nfc/"))return;
            try{startEmulateMessage(NdefWorkspace.decode(data).toByteArray());}
            catch(Exception e){stop(false);event("idle","Invalid NDEF message.");}
        });}
        @JavascriptInterface public void stopNfc(){runOnUiThread(()->{if(onPage("/nfc/"))stop(true);});}
        @JavascriptInterface public void emulateNfc(String format,String text,String title){runOnUiThread(()->{if(resumed&&onPage("/nfc/"))startEmulate(format,text,title);});}
        @JavascriptInterface public void savePng(String encoded,String name){
            runOnUiThread(()->{
                if(!resumed||!onPage("/codes/")||pendingPng!=null||encoded==null||encoded.length()>12*1024*1024)return;
                try{
                    byte[] bytes=Base64.decode(encoded,Base64.DEFAULT);
                    if(bytes.length<8||bytes[0]!=(byte)0x89||bytes[1]!=0x50||bytes[2]!=0x4e||bytes[3]!=0x47)return;
                    pendingPng=bytes;
                    Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).setType("image/png").addCategory(Intent.CATEGORY_OPENABLE)
                            .putExtra(Intent.EXTRA_TITLE,name!=null&&name.matches("[a-z0-9]+\\.png")?name:"code.png");
                    startActivityForResult(i,SAVE_IMAGE);
                }catch(RuntimeException e){pendingPng=null;Toast.makeText(MainActivity.this,"Unable to save PNG",Toast.LENGTH_SHORT).show();}
            });
        }
    }
    private boolean validExportPage(){return !currentPath.isEmpty();}
    void exportResult(String token,boolean success,String message){runOnUiThread(()->{if(web!=null)web.evaluateJavascript("window.peaDownloadComplete&&window.peaDownloadComplete("+JSONObject.quote(token)+","+success+","+JSONObject.quote(message)+")",null);});}
    void chooseExport(Intent intent){startActivityForResult(intent,NativeExport.REQUEST);}
    private void event(String state,String message){
        if(onPage("/nfc/"))web.evaluateJavascript("window.peaNfcEvent&&window.peaNfcEvent("+JSONObject.quote(state)+","+JSONObject.quote(message)+")",null);
    }
    private boolean ready(){
        if(adapter==null){event("idle","NFC is not available on this device.");return false;}
        if(!adapter.isEnabled()){event("idle","Enable NFC in Android settings.");return false;}
        return true;
    }
    private void stop(boolean report){
        epoch++;
        NdefService.disarm();
        if(reading&&adapter!=null)try{adapter.disableReaderMode(this);}catch(RuntimeException ignored){}
        if(emulating&&hce!=null){
            try{hce.unsetPreferredService(this);}catch(RuntimeException ignored){}
            try{hce.removeAidsForService(service,CardEmulation.CATEGORY_OTHER);}catch(RuntimeException ignored){}
        }
        if(reading||emulating)getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        reading=emulating=false;
        if(report)event("idle","Stopped.");
    }
    private void startRead(boolean continuous,boolean identifyOnly){
        stop(false);
        if(!ready())return;
        final long token=epoch;
        try{
            reading=true;
            adapter.enableReaderMode(this,tag->{
                if(!activeWrite(token))return;
                String data=inspect(tag,identifyOnly,()->activeWrite(token));
                runOnUiThread(()->{
                    if(token!=epoch||!resumed||!reading||!onPage("/nfc/"))return;
                    if(!continuous)stop(false);event(continuous?"scan":"result",data);
                });
            },NfcAdapter.FLAG_READER_NFC_A|NfcAdapter.FLAG_READER_NFC_B|NfcAdapter.FLAG_READER_NFC_F|NfcAdapter.FLAG_READER_NFC_V|NfcAdapter.FLAG_READER_NFC_BARCODE|(identifyOnly?NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK:0),null);
            getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            event("reading",identifyOnly?"Identifying chip. Hold the bracelet against the NFC antenna.":"Reading NFC. Hold the tag still until detected.");
        }catch(RuntimeException e){stop(false);event("idle","Unable to start NFC reader.");}
    }
    private boolean activeWrite(long token){
        return token==epoch&&resumed&&reading&&"/nfc/".equals(currentPath);
    }
    private void startWrite(String format,String text,String title,boolean replace,boolean initialize){
        try{startWriteMessage(new NdefMessage(NdefFormats.encodeForWrite(format,text,title)),replace,initialize);}
        catch(Exception e){stop(false);event("idle",e instanceof IllegalArgumentException&&e.getMessage()!=null?e.getMessage():"Invalid NDEF message.");}
    }
    private void startWriteMessage(final NdefMessage message,boolean replace,boolean initialize){
        stop(false);
        if(!ready())return;
        try{
            final long token=epoch;
            final java.util.concurrent.atomic.AtomicBoolean claimed=new java.util.concurrent.atomic.AtomicBoolean();
            reading=true;
            adapter.enableReaderMode(this,tag->{
                if(!activeWrite(token)||!claimed.compareAndSet(false,true))return;
                String result=NdefWriter.write(tag,message,replace,initialize,()->activeWrite(token));
                runOnUiThread(()->{
                    if(!activeWrite(token)||!onPage("/nfc/"))return;
                    stop(false);event("idle",result);
                });
            },NfcAdapter.FLAG_READER_NFC_A|NfcAdapter.FLAG_READER_NFC_B|NfcAdapter.FLAG_READER_NFC_F|NfcAdapter.FLAG_READER_NFC_V,null);
            getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            event("writing","Hold a writable tag near the phone until writing finishes.");
        }catch(IllegalArgumentException e){stop(false);event("idle",e.getMessage()==null?"Invalid NDEF content.":e.getMessage());}
        catch(Exception e){stop(false);event("idle","Unable to start NFC writer.");}
    }
    private void startEmulate(String format,String text,String title){
        try{startEmulateMessage(NdefFormats.encode(format,text,title));}
        catch(Exception e){stop(false);event("idle",e instanceof IllegalArgumentException&&e.getMessage()!=null?e.getMessage():"Invalid NDEF message.");}
    }
    private void startEmulateMessage(byte[] ndef){
        stop(false);
        if(!ready())return;
        if(hce==null){event("idle","Card emulation is not supported on this device.");return;}
        try{
            if(ndef.length>2048)throw new IllegalArgumentException("NDEF exceeds 2048 bytes");
            emulating=true;
            if(!hce.registerAidsForService(service,CardEmulation.CATEGORY_OTHER,Collections.singletonList(Type4.AID))||
                    !hce.setPreferredService(this,service))throw new IllegalStateException();
            NdefService.arm(ndef);
            getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            event("emulating","Ready. Hold near an NDEF reader.");
        }catch(IllegalArgumentException e){stop(false);event("idle",e.getMessage()==null?"Invalid NDEF content.":e.getMessage());}
        catch(RuntimeException e){stop(false);event("idle","Unable to start card emulation.");}
    }
    private static final String MESH_NFC_MIME="application/vnd.mnml.openpgp-key";
    private void meshNfcEvent(int token,int request,String state,String key){
        if(resumed&&onPage("/instruments/"))web.evaluateJavascript("window.peaMeshNfc&&window.peaMeshNfc("+token+","+request+","+JSONObject.quote(state)+","+JSONObject.quote(key)+")",null);
    }
    private void startMeshNfc(String mode,String type,String recipient,int token,int request){
        stop(false);meshRadio.clearTap();
        if("stop".equals(mode)){meshNfcEvent(token,request,"Stopped","");return;}
        if(!meshRadio.canExchange()){meshNfcEvent(token,request,"Create a session first","");return;}
        if(adapter==null||!adapter.isEnabled()){meshNfcEvent(token,request,"Enable NFC","");return;}
        final long nfcEpoch=epoch;
        try{
            if("share".equals(mode)){
                if(hce==null)throw new IllegalStateException();
                String key=meshRadio.shareText(type,recipient);
                if(key.isEmpty())throw new IllegalStateException();
                byte[] ndef=new NdefMessage(NdefRecord.createMime(MESH_NFC_MIME,key.getBytes(StandardCharsets.US_ASCII))).toByteArray();
                if(ndef.length>2048)throw new IllegalArgumentException();
                emulating=true;
                if(!hce.registerAidsForService(service,CardEmulation.CATEGORY_OTHER,Collections.singletonList(Type4.MESH_AID))||
                   !hce.setPreferredService(this,service))throw new IllegalStateException();
                NdefService.arm(ndef,true);
                meshNfcEvent(token,request,"Ready to share. Tap the receiving phone.","");
            }else if("receive".equals(mode)){
                reading=true;java.util.concurrent.atomic.AtomicBoolean claimed=new java.util.concurrent.atomic.AtomicBoolean();
                adapter.enableReaderMode(this,tag->{
                    if(epoch!=nfcEpoch||!resumed||!reading||!claimed.compareAndSet(false,true))return;
                    String key="";try{key=readMeshKey(tag);}catch(Exception ignored){}
                    final String result=key;
                    runOnUiThread(()->{
                        if(epoch!=nfcEpoch||!resumed||!reading||!onPage("/instruments/")||!meshRadio.canExchange())return;
                        if(result.isEmpty()){
                            claimed.set(false);
                            meshNfcEvent(token,request,"No compatible key received. Reposition both phones and retry.","");
                            return;
                        }
                        stop(false);
                        meshNfcEvent(token,request,"Public key received. Verify and import.","");
                        meshRadio.receivedTap(result);
                    });
                },NfcAdapter.FLAG_READER_NFC_A|NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK|NfcAdapter.FLAG_READER_NO_PLATFORM_SOUNDS,null);
                meshNfcEvent(token,request,"Ready to receive. Tap the sharing phone.","");
            }else throw new IllegalArgumentException();
            getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            ui.postDelayed(()->{if(epoch==nfcEpoch){stop(false);meshNfcEvent(token,request,"NFC exchange timed out","");}},60000);
        }catch(Exception e){stop(false);meshNfcEvent(token,request,"NFC exchange unavailable","");}
    }
    private static byte[] meshApdu(IsoDep iso,byte[] command,int expected)throws IOException{
        byte[] response=iso.transceive(command);
        if(response==null||response.length!=expected+2||response[expected]!=(byte)0x90||response[expected+1]!=0)throw new IOException("NFC response");
        return Arrays.copyOf(response,expected);
    }
    private static byte[] meshReadFile(IsoDep iso,int offset,int size)throws IOException{
        return meshApdu(iso,new byte[]{0,(byte)0xb0,(byte)(offset>>>8),(byte)offset,(byte)size},size);
    }
    private static String readMeshKey(Tag tag)throws Exception{
        IsoDep iso=IsoDep.get(tag);if(iso==null)throw new IOException("Not ISO-DEP");
        try{
            iso.connect();iso.setTimeout(2000);
            meshApdu(iso,new byte[]{0,(byte)0xa4,4,0,10,(byte)0xf0,0x6d,0x6e,0x6d,0x6c,0x4d,0x45,0x53,0x48,1,0},0);
            meshApdu(iso,new byte[]{0,(byte)0xa4,0,0x0c,2,(byte)0xe1,4},0);
            byte[] length=meshReadFile(iso,0,2);int size=(length[0]&255)*256+(length[1]&255);
            if(size<1||size>2048)throw new IOException("NDEF size");
            ByteArrayOutputStream data=new ByteArrayOutputStream();
            for(int offset=0;offset<size;){int count=Math.min(240,size-offset);data.write(meshReadFile(iso,offset+2,count));offset+=count;}
            NdefRecord[] records=new NdefMessage(data.toByteArray()).getRecords();
            if(records.length!=1||records[0].getTnf()!=NdefRecord.TNF_MIME_MEDIA||!MESH_NFC_MIME.equals(new String(records[0].getType(),StandardCharsets.US_ASCII)))throw new IOException("NDEF type");
            byte[] payload=records[0].getPayload();
            if(payload.length>MeshProtocol.MAX_KEY_TEXT)throw new IOException("Key size");
            String key=new String(payload,StandardCharsets.US_ASCII);
            if(!key.startsWith("-----BEGIN PGP PUBLIC KEY BLOCK-----")&&!key.startsWith("-----BEGIN PGP MESSAGE-----"))throw new IOException("Key format");
            return key;
        }finally{try{iso.close();}catch(IOException ignored){}}
    }
    private static String hex(byte[] data){
        if(data==null)return "";
        StringBuilder b=new StringBuilder();int n=Math.min(data.length,512);
        final char[] chars="0123456789ABCDEF".toCharArray();
        for(int i=0;i<n;i++){int x=data[i]&255;b.append(chars[x>>>4]).append(chars[x&15]);}
        if(data.length>n)b.append("… (").append(data.length).append(" bytes)");
        return b.toString();
    }
    private static String inspect(Tag tag,boolean identifyOnly,java.util.function.BooleanSupplier active){
        NdefMessage message=null;
        String kind="NFC tag";
        StringBuilder b=new StringBuilder("Identifier (hex): ").append(hex(tag.getId())).append('\n').append(NfcIdentity.identifierDetails(tag.getId()));
        for(String tech:tag.getTechList())b.append("Technology: ").append(tech.substring(tech.lastIndexOf('.')+1)).append('\n');
        try{
            NfcA a=NfcA.get(tag);
            if(a!=null)b.append("ATQA: ").append(hex(a.getAtqa())).append("\nSAK: ").append(Integer.toHexString(a.getSak()&255)).append('\n');
            NfcB nb=NfcB.get(tag);
            if(nb!=null)b.append("Application data: ").append(hex(nb.getApplicationData())).append("\nProtocol info: ").append(hex(nb.getProtocolInfo())).append('\n');
            NfcF f=NfcF.get(tag);
            if(f!=null)b.append("System code: ").append(hex(f.getSystemCode())).append("\nManufacturer: ").append(hex(f.getManufacturer())).append('\n');
            NfcV v=NfcV.get(tag);
            if(v!=null)b.append("DSFID: ").append(Integer.toHexString(v.getDsfId()&255)).append('\n');
            IsoDep iso=IsoDep.get(tag);
            if(iso!=null)b.append("Historical bytes: ").append(hex(iso.getHistoricalBytes())).append("\nHigher-layer response: ").append(hex(iso.getHiLayerResponse())).append('\n');
            NfcBarcode barcode=NfcBarcode.get(tag);
            if(barcode!=null)b.append("NFC barcode: ").append(hex(barcode.getBarcode())).append("\nBarcode type: ").append(barcode.getType()).append("\n");
            MifareClassic classic=MifareClassic.get(tag);
            if(classic!=null)b.append("MIFARE Classic capacity: ").append(classic.getSize()).append(" bytes\nSectors: ").append(classic.getSectorCount()).append("\n");
            MifareUltralight ultra=MifareUltralight.get(tag);
            if(ultra!=null)b.append("MIFARE Ultralight type: ").append(ultra.getType()).append("\n");
            Ndef n=Ndef.get(tag);
            kind=a!=null?NfcIdentity.typeA(a.getSak(),iso!=null,classic!=null,ultra!=null):v!=null?"NFC-V (ISO 15693)":f!=null?"NFC-F (FeliCa-compatible)":iso!=null?"ISO-DEP (NFC-B)":nb!=null?"NFC-B":barcode!=null?"NFC barcode":"NFC tag";
            b.append("\nDetected chip: ").append(kind).append('\n');
            if(classic==null&&a!=null&&kind.contains("MIFARE Classic"))
                b.append("Classic sector interface not exposed by this scan/device.\n");
            if(identifyOnly){
                b.append("NDEF: Not checked (chip identification mode).\nUse the normal scan to read an NDEF message.");
                return snapshot(tag,kind,b.toString(),null);
            }
            if(n==null){
                b.append(NdefFormatable.get(tag)!=null?"NDEF: Not formatted":"NDEF: Not detected");
            }else{
                b.append("NDEF type: ").append(n.getType()).append("\nCapacity: ").append(n.getMaxSize()).append(" bytes\nWritable: ").append(n.isWritable()?"yes":"no").append('\n');
                try{
                    message=n.getCachedNdefMessage();
                    if(message==null){try{n.connect();message=n.getNdefMessage();}finally{n.close();}}
                    if(message==null)b.append("Empty NDEF message.\n");
                    else b.append("Message: ").append(message.toByteArray().length).append(" bytes\n");
                }catch(Exception e){b.append("NDEF message could not be read.\n");}
            }
            if(active.getAsBoolean()){
                if(a!=null&&iso==null&&classic==null&&(ultra!=null||(a.getSak()&255)==0)){
                    int end=ultra==null?0:ultra.getType()==MifareUltralight.TYPE_ULTRALIGHT?16:ultra.getType()==MifareUltralight.TYPE_ULTRALIGHT_C?40:0;
                    try{
                        a.connect();a.setTimeout(750);
                        b.append(NfcPublicMemory.type2(a::transceive,active,end));
                    }catch(Exception e){b.append("\nType 2 memory connection unavailable.\n");}
                    finally{try{a.close();}catch(Exception ignored){}}
                }else if(v!=null){
                    try{
                        v.connect();
                        b.append(NfcPublicMemory.vicinity(v::transceive,active,tag.getId()));
                    }catch(Exception e){b.append("\nISO 15693 memory connection unavailable.\n");}
                    finally{try{v.close();}catch(Exception ignored){}}
                }else if(n==null||message==null){
                    b.append("\nNo standard unauthenticated memory reader is available for this chip type.\n");
                }
            }
        }catch(SecurityException e){b.append("\nTag data unavailable. Scan again.");}
        catch(Exception e){b.append("\nUnable to read tag data.");}
        return snapshot(tag,kind,b.toString(),message);
    }
    private static String snapshot(Tag tag,String kind,String info,NdefMessage message){
        return NdefWorkspace.response(()->{
            JSONObject out=new JSONObject().put("uid",hex(tag.getId())).put("kind",kind).put("info",info);
            if(message!=null){
                try{out.put("message",NdefWorkspace.describe(message));}
                catch(Exception e){out.put("info",info+"\nNDEF exceeds workspace capacity or could not be decoded.");}
            }
            return out;
        });
    }
    @Override protected void onResume(){super.onResume();resumed=true;if(nativeHome&&web!=null&&!homeSnapshot.pending()){homeSnapshot.reset();scheduleHomeReclaim();}AndroidSystem.setActive(true);AndroidSystem.setNotesRecording("/notes/edit/".equals(currentPath));if(web!=null&&!nativeHome){web.onResume();finishMeshHandoff();if(onPage("/instruments/")&&meshRadio!=null)web.evaluateJavascript("window.peaMeshForeground&&window.peaMeshForeground("+meshRadio.foreground()+")",null);if(onPage("/monitor/")||onPage("/instruments/"))web.evaluateJavascript("window.peaMonitorForeground&&window.peaMonitorForeground()",null);if(onPage("/games/dice/"))web.evaluateJavascript("window.peaDiceForeground&&window.peaDiceForeground()",null);if(onPage("/codes/"))web.evaluateJavascript("window.peaCardForeground&&window.peaCardForeground()",null);if(rssReaderPage())web.evaluateJavascript("window.peaRssForeground&&window.peaRssForeground()",null);if(notesReminderPage())web.evaluateJavascript("window.peaReminderCapabilities&&window.peaReminderCapabilities()",null);if(onPage("/rss/settings/"))web.evaluateJavascript("window.peaRssNotificationPermission&&window.peaRssNotificationPermission()",null);}updateRuntimeState();if(sessionToken!=null||remoteRuntime!=null||nativeHome&&web==null)new Thread(()->{
        try{restoreRuntimeSchedules();}
        catch(Throwable e){AppDiagnostics.warn("Reschedule failed",e);}
    },"pea-reschedule").start();}
    @Override protected void onPause(){resumed=false;stopRssStream();stopMorse();clearMeshNotification();meshVisibleRoom="";clearNotesAwake();AndroidSystem.setNotesRecording(false);AndroidSystem.setActive(false);updateRuntimeState();if(tetrisTilt!=null)tetrisTilt.stop();if(diceShake!=null)diceShake.stop();if(monitorSensors!=null)monitorSensors.stop();if(monitorInstruments!=null)monitorInstruments.stop();if(measurementCamera!=null)measurementCamera.stop();stopHeart();if(meshRadio!=null&&!meshHandoffValid()){if(onPage("/instruments/"))meshRadio.background();else meshRadio.stop();}if(onPage("/monitor/")||onPage("/instruments/"))web.evaluateJavascript("window.peaMonitorBackground&&window.peaMonitorBackground();window.peaMeasurementBackground&&window.peaMeasurementBackground("+meshHandoffValid()+")",null);if(onPage("/points/")||onPage("/notes/edit/"))web.evaluateJavascript("window.peaPointBackground&&window.peaPointBackground()",null);if(onPage("/games/dice/"))web.evaluateJavascript("window.peaDiceBackground&&window.peaDiceBackground()",null);if(onPage("/codes/"))web.evaluateJavascript("window.peaCardBackground&&window.peaCardBackground()",null);if(rssReaderPage())web.evaluateJavascript("window.peaRssBackground&&window.peaRssBackground()",null);if(tetrisPage())web.evaluateJavascript("window.peaTetrisBackground&&window.peaTetrisBackground()",null);stop(false);event("suspended","");if(web!=null)web.onPause();super.onPause();}
    private String local(String en,String it){return "it".equals(currentLanguage)?it:en;}
    private static int hexColor(String value,int fallback){
        if(value==null||!value.matches("#[0-9a-fA-F]{6}"))return fallback;
        return Color.parseColor(value);
    }
    private static double contrastRatio(int a,int b){
        double x=Color.luminance(a),y=Color.luminance(b);
        return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
    }
    private void styleDialogText(android.view.View view){
        if(view instanceof android.widget.Button){
            ((android.widget.Button)view).setTextColor(dialogAccent);
        }else if(view instanceof android.widget.TextView){
            android.widget.TextView text=(android.widget.TextView)view;
            text.setTextColor(dialogForeground);
            if(view instanceof android.widget.EditText){
                text.setHintTextColor(dialogForeground);
                text.setBackgroundTintList(android.content.res.ColorStateList.valueOf(dialogAccent));
            }
        }
        if(view instanceof android.view.ViewGroup){
            android.view.ViewGroup group=(android.view.ViewGroup)view;
            for(int i=0;i<group.getChildCount();i++)styleDialogText(group.getChildAt(i));
        }
    }
    private void showThemed(android.app.AlertDialog dialog){
        dialog.show();
        android.view.Window window=dialog.getWindow();
        if(window!=null){
            float dp=getResources().getDisplayMetrics().density;
            android.graphics.drawable.GradientDrawable surface=new android.graphics.drawable.GradientDrawable();
            surface.setColor(dialogBackground);surface.setCornerRadius(4*dp);
            window.setBackgroundDrawable(new android.graphics.drawable.InsetDrawable(surface,(int)(16*dp)));
            styleDialogText(window.getDecorView());
        }
    }
    private android.app.AlertDialog.Builder dialogBuilder(){
        return new android.app.AlertDialog.Builder(this,"light".equals(currentTheme)?android.R.style.Theme_Material_Light_Dialog_Alert:android.R.style.Theme_Material_Dialog_Alert);
    }
    private boolean jsConfirm(String url,String message,JsResult result){
        if(!trusted(Uri.parse(url))){result.cancel();return true;}
        showThemed(dialogBuilder().setTitle(local("Confirm","Conferma")).setMessage(message).setNegativeButton(local("Cancel","Annulla"),(d,w)->result.cancel()).setPositiveButton(local("OK","Conferma"),(d,w)->result.confirm()).setOnCancelListener(d->result.cancel()).create());
        return true;
    }
    private boolean jsPrompt(String url,String message,String value,JsPromptResult result){
        if(!trusted(Uri.parse(url))){result.cancel();return true;}
        android.app.AlertDialog.Builder builder=dialogBuilder();
        android.widget.EditText input=new android.widget.EditText(builder.getContext());
        input.setText(value==null?"":value);input.setSelectAllOnFocus(true);input.setSingleLine(false);
        FrameLayout content=new FrameLayout(builder.getContext());
        int inset=(int)(24*getResources().getDisplayMetrics().density);content.setPadding(inset,0,inset,0);content.addView(input,new FrameLayout.LayoutParams(-1,-2));
        android.app.AlertDialog dialog=builder.setTitle(message).setView(content)
          .setNegativeButton(local("Cancel","Annulla"),(d,w)->result.cancel()).setPositiveButton(local("OK","Conferma"),(d,w)->result.confirm(input.getText().toString())).setOnCancelListener(d->result.cancel()).create();
        input.requestFocus();dialog.getWindow().setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);showThemed(dialog);return true;
    }
    private void navigateBack(){
        if(nativeHome){moveTaskToBack(true);return;}
        if(rssStream!=null&&rssStream.open()){stopRssStream();return;}
        if(web==null||backPending)return;
        if(!validPage()){moveTaskToBack(true);return;}
        backPending=true;
        web.evaluateJavascript("window.peaBack ? window.peaBack() : false",value->{
            backPending=false;
            if("false".equals(value)&&onPage("/"))moveTaskToBack(true);
            else if("false".equals(value)&&validPage())web.loadUrl(ORIGIN+"/");
        });
    }
    @Override protected void onSaveInstanceState(Bundle state){
        super.onSaveInstanceState(state);
        if(rendererRecoveryPath!=null)state.putString("mnml.rendererRecovery",rendererRecoveryPath);
    }
    private void recoverRenderer(WebView failed,boolean crashed){
        if(rendererRecovering)return;
        rendererRecovering=true;invalidateHomeSnapshot();
        if(nativeHome){nativeHome=false;nativeLauncher.release();}
        AppDiagnostics.warn(crashed?"WebView renderer crashed":"WebView renderer reclaimed");
        // Use the last committed local route, including the note ID from
        // history.replaceState. Do not retain or restore a volatile chat.
        String route=lastTrustedPage;
        if(route.startsWith("/notes/edit/"))route="/notes/";
        if(route.startsWith("/instruments/")||route.startsWith("/media/")||route.startsWith("/nfc/"))route=route.split("[?#]",2)[0];
        long now=android.os.SystemClock.elapsedRealtime();
        boolean repeated=lastRendererRecovery!=0&&now-lastRendererRecovery<30000;
        boolean terminal=repeated&&"/".equals(route);
        lastRendererRecovery=now;
        rendererRecoveryPath=repeated?"/":route;
        resumed=false;epoch++;backPending=false;
        stopRssStream();stopMorse();stopHeart();stop(false);
        tetrisTilt.stop();diceShake.stop();monitorSensors.stop();monitorInstruments.stop();measurementCamera.stop();
        if(meshRadio!=null)meshRadio.stop();clearMeshNotification();meshVisibleRoom="";clearNotesAwake();
        AndroidSystem.setNotesRecording(false);updateRuntimeState();
        if(export!=null)export.cancelPreparation();
        if(capture!=null)capture.destroy();
        chooser=null;pendingCamera=null;pendingPng=null;
        web=null;
        if(failed.getParent() instanceof android.view.ViewGroup)((android.view.ViewGroup)failed.getParent()).removeView(failed);
        failed.destroy();
        if(terminal){
            // A repeated launcher failure must not spin through recreations.
            android.widget.TextView message=new android.widget.TextView(this);
            message.setText(local("Unable to restore the screen. Tap to retry.","Impossibile ripristinare la schermata. Tocca per riprovare."));
            message.setTextColor(dialogForeground);message.setBackgroundColor(dialogBackground);message.setPadding(24,48,24,24);
            message.setOnClickListener(v->{lastRendererRecovery=0;recreate();});setContentView(message);
        }else ui.post(()->{if(!isFinishing()&&!isDestroyed())recreate();});
    }
    // API 33+ uses the registered OnBackInvokedCallback in onCreate;
    // this override is the required compatibility path for API 29–32.
    @android.annotation.SuppressLint("GestureBackNavigation")
    @Override public void onBackPressed(){navigateBack();}
    @Override public void onTrimMemory(int level){
        super.onTrimMemory(level);
        if(web!=null&&!resumed&&level>=android.content.ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN){
            if(nativeHome)reclaimHome();else web.clearCache(false);
        }
    }
    @Override protected void onDestroy(){
        invalidateHomeSnapshot();
        if(nativeLauncher!=null)nativeLauncher.release();
        if(BuildConfig.RUNTIME_PILOT)AndroidSystem.nativeHomeTimer(false);
        runtimeAttempt++;runtimeConnecting=false;clearRuntimeRetry();
        if(BuildConfig.RUNTIME_PILOT)releaseRuntimeLease();runtimeState.shutdownNow();runtimeAdmission.shutdownNow();
        stopRssStream();
        if(android.os.Build.VERSION.SDK_INT>=33&&backCallback!=null)getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backCallback);
        stop(false);
        if(chooser!=null){chooser.onReceiveValue(null);chooser=null;}
        if(pendingCamera!=null){pendingCamera.deny();pendingCamera=null;}
        AndroidSystem.setNotesRecording(false);
        if(tetrisTilt!=null)tetrisTilt.stop();
        if(diceShake!=null)diceShake.stop();
        if(monitorSensors!=null)monitorSensors.stop();
        if(monitorInstruments!=null)monitorInstruments.destroy();if(measurementCamera!=null)measurementCamera.destroy();stopHeart();if(meshRadio!=null)meshRadio.stop();clearMeshNotification();
        if(morse!=null)morse.destroy();if(morseAudio!=null)morseAudio.destroy();if(capture!=null)capture.destroy();
        pendingPng=null;if(export!=null)export.destroy();ui.removeCallbacksAndMessages(null);
        if(web!=null){web.removeJavascriptInterface("PeaNative");web.clearCache(true);web.destroy();web=null;}
        super.onDestroy();
    }
}
