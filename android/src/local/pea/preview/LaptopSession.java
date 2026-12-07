package local.pea.preview;

import android.app.*;
import android.content.*;
import android.net.*;
import android.os.*;
import com.chaquo.python.PyObject;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.cert.*;
import java.util.concurrent.*;
import org.json.JSONObject;

/** Service owns the Wi-Fi identity, TLS listener and foreground indicator. */
public final class LaptopSession extends Service {
    private static final String CHANNEL="pea-laptop";
    private static final int NOTICE=18771;
    static final ExecutorService worker=Executors.newSingleThreadExecutor();
    private static volatile Wifi binding;
    private static volatile LaptopSession instance;
    private static volatile String error="";
    private static volatile boolean starting;
    private static final Handler main=new Handler(Looper.getMainLooper());
    static final class Wifi {
        final ConnectivityManager manager;final Network network;final String ip;final int prefix;
        Wifi(ConnectivityManager manager,Network network,String ip,int prefix){this.manager=manager;this.network=network;this.ip=ip;this.prefix=prefix;}
        boolean ready(){
            NetworkCapabilities c=manager.getNetworkCapabilities(network);LinkProperties l=manager.getLinkProperties(network);
            if(!network.equals(manager.getActiveNetwork())||c==null||l==null||!c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)||c.hasTransport(NetworkCapabilities.TRANSPORT_VPN))return false;
            for(LinkAddress a:l.getLinkAddresses())if(a.getAddress().getHostAddress().equals(ip)&&a.getPrefixLength()==prefix)return true;
            return false;
        }
    }
    static Wifi wifi(Context context){
        ConnectivityManager manager=context.getSystemService(ConnectivityManager.class);
        if(manager==null)return null;
        Network network=manager.getActiveNetwork();
        if(network==null)return null;
        NetworkCapabilities cap=manager.getNetworkCapabilities(network);LinkProperties props=manager.getLinkProperties(network);
        if(cap==null||props==null||!cap.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)||cap.hasTransport(NetworkCapabilities.TRANSPORT_VPN))return null;
        for(LinkAddress a:props.getLinkAddresses())if(a.getAddress() instanceof Inet4Address&&!a.getAddress().isLoopbackAddress()&&a.getPrefixLength()>=16&&a.getPrefixLength()<=30)
            return new Wifi(manager,network,a.getAddress().getHostAddress(),a.getPrefixLength());
        return null;
    }
    public static boolean networkReady(){try{Wifi w=binding;return w!=null&&w.ready();}catch(RuntimeException e){return false;}}
    static File directory(Context context){return new File(context.getFilesDir(),"planner-laptop-tls");}
    static boolean configured(Context context,Wifi w){
        if(w==null)return false;
        try{
            File d=directory(context);
            if(!new String(Files.readAllBytes(new File(d,"address").toPath()),StandardCharsets.US_ASCII).equals(w.ip)||!new File(d,"server.key").isFile())return false;
            try(InputStream in=new FileInputStream(new File(d,"server.pem"))){
                X509Certificate c=(X509Certificate)CertificateFactory.getInstance("X.509").generateCertificate(in);c.checkValidity();
                return c.getNotAfter().getTime()>System.currentTimeMillis()+3600000;
            }
        }catch(Exception e){return false;}
    }
    static byte[] publicCertificate(Context context)throws IOException{return Files.readAllBytes(new File(directory(context),"mnml-laptop-ca.cer").toPath());}
    static JSONObject status(Context context){
        JSONObject result=new JSONObject();
        try{
            Wifi w=wifi(context);
            result.put("wifi",w!=null);result.put("address",w==null?"":w.ip);result.put("configured",configured(context,w));
            if(configured(context,w))result.put("certificate",LaptopCertificate.fingerprint(publicCertificate(context)));
            result.put("starting",starting);result.put("error",error);
            if(instance!=null&&!starting){
                JSONObject runtime=new JSONObject(EmbeddedRuntime.prepare(context).callAttr("laptop_status").toString());
                for(java.util.Iterator<String> it=runtime.keys();it.hasNext();){String k=it.next();result.put(k,runtime.get(k));}
            }
        }catch(Exception e){try{result.put("error","Laptop status unavailable");}catch(Exception ignored){}}
        return result;
    }
    static void provision(Context context)throws Exception{
        if(instance!=null||starting)throw new IllegalStateException("Disconnect first");
        Wifi w=wifi(context);if(w==null)throw new IllegalStateException("Connect to Wi-Fi first");
        LaptopCertificate.save(directory(context),LaptopCertificate.generate(w.ip),w.ip);
        error="";
    }
    static void start(Context context){
        if(BuildConfig.RUNTIME_PILOT)throw new IllegalStateException("Unavailable in runtime pilot");
        if(!context.getSystemService(NotificationManager.class).areNotificationsEnabled())throw new IllegalStateException("Enable notifications before connecting a laptop");
        if(instance!=null||starting)throw new IllegalStateException("Laptop session already exists");
        Wifi w=wifi(context);if(!configured(context,w))throw new IllegalStateException("Provision and trust the certificate first");
        starting=true;error="";
        try{context.startForegroundService(new Intent(context,LaptopSession.class).setAction("start"));}
        catch(RuntimeException e){starting=false;throw e;}
    }
    static void disconnect(Context context){
        LaptopSession service=instance;
        if(service!=null)service.finish("Disconnected");
        else context.stopService(new Intent(context,LaptopSession.class));
    }
    static void approve(Context context,String challenge,String code)throws Exception{
        if(instance==null||starting||!networkReady())throw new IllegalStateException("Pairing unavailable");
        EmbeddedRuntime.prepare(context).callAttr("laptop_approve",challenge,code);
    }
    @Override public IBinder onBind(Intent intent){return null;}
    @Override public int onStartCommand(Intent intent,int flags,int id){
        if(intent==null||"stop".equals(intent.getAction())){finish("Disconnected");return START_NOT_STICKY;}
        if(instance!=null)return START_NOT_STICKY;
        instance=this;
        NotificationManager manager=getSystemService(NotificationManager.class);
        manager.createNotificationChannel(new NotificationChannel(CHANNEL,"Planner laptop connection",NotificationManager.IMPORTANCE_LOW));
        startForeground(NOTICE,notice("Preparing secure laptop connection"));
        worker.execute(()->{
            try{
                Wifi w=wifi(this);if(!configured(this,w)||instance!=this)throw new IOException("Wi-Fi or certificate changed");
                binding=w;File d=directory(this);
                PyObject py=EmbeddedRuntime.prepare(this);
                py.callAttr("laptop_start",w.ip,w.prefix,new File(d,"server.pem").getAbsolutePath(),new File(d,"server.key").getAbsolutePath());
                if(instance!=this){binding=null;py.callAttr("laptop_stop");return;}
                starting=false;main.post(check);
            }catch(Exception e){starting=false;main.post(()->{if(instance==this)finish("Unable to start secure listener");});}
        });
        return START_NOT_STICKY;
    }
    private Notification notice(String label){
        PendingIntent stop=PendingIntent.getService(this,18771,new Intent(this,LaptopSession.class).setAction("stop"),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        PendingIntent open=PendingIntent.getActivity(this,18772,new Intent(this,MainActivity.class).setData(Uri.parse("pea-laptop:settings")),PendingIntent.FLAG_IMMUTABLE|PendingIntent.FLAG_UPDATE_CURRENT);
        return new Notification.Builder(this,CHANNEL).setSmallIcon(android.R.drawable.stat_sys_upload_done).setContentTitle("mnml · Laptop").setContentText(label).setOngoing(true).setContentIntent(open).addAction(new Notification.Action.Builder(null,"Disconnect",stop).build()).build();
    }
    private final Runnable check=new Runnable(){public void run(){
        if(instance!=LaptopSession.this)return;
        worker.execute(()->{
            try{
                JSONObject s=new JSONObject(EmbeddedRuntime.prepare(LaptopSession.this).callAttr("laptop_status").toString());
                String state=s.optString("state");
                if(!networkReady()||state.equals("off")){main.post(()->{if(instance==LaptopSession.this)finish("Session ended");});return;}
                main.post(()->{
                    if(instance!=LaptopSession.this)return;
                    getSystemService(NotificationManager.class).notify(NOTICE,notice(state.equals("connected")?"Connected · "+s.optInt("remaining")+" s remaining":"Waiting for laptop pairing"));
                    main.postDelayed(check,1000);
                });
            }catch(Exception e){main.post(()->{if(instance==LaptopSession.this)finish("Session ended");});}
        });
    }};
    private void finish(String reason){
        error=reason;binding=null;starting=false;
        main.removeCallbacks(check);
        // Immediately block new requests via the network check, then revoke and close.
        worker.execute(()->{try{if(com.chaquo.python.Python.isStarted())EmbeddedRuntime.prepare(this).callAttr("laptop_stop");}catch(Exception ignored){}});
        instance=null;stopForeground(STOP_FOREGROUND_REMOVE);stopSelf();
    }
    @Override public void onDestroy(){
        if(instance==this){binding=null;starting=false;instance=null;main.removeCallbacks(check);worker.execute(()->{try{EmbeddedRuntime.prepare(this).callAttr("laptop_stop");}catch(Exception ignored){}});}
        super.onDestroy();
    }
}
