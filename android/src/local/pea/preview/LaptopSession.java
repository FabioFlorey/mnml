package local.pea.preview;

import android.app.*;
import android.content.*;
import android.net.*;
import android.os.*;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.security.cert.*;
import java.util.concurrent.*;
import org.json.JSONObject;

/** Service owns the Wi-Fi identity, TLS listener and foreground indicator. */
public final class LaptopSession extends Service {
  private static final String CHANNEL = "pea-laptop";
  private static final int NOTICE = 18771;
  static final ExecutorService worker = Executors.newSingleThreadExecutor();
  private static volatile Wifi binding;
  private static volatile LaptopSession instance;
  private static volatile String error = "";
  private static volatile boolean starting;
  private static volatile String requested = "";
  private volatile LaptopRuntimeLease lease;
  private volatile JSONObject runtimeStatus = new JSONObject();

  private static final Handler main = new Handler(Looper.getMainLooper());

  static final class Wifi {
    final ConnectivityManager manager;
    final Network network;
    final String ip;
    final int prefix;

    Wifi(ConnectivityManager manager, Network network, String ip, int prefix) {
      this.manager = manager;
      this.network = network;
      this.ip = ip;
      this.prefix = prefix;
    }

    boolean ready() {
      NetworkCapabilities c = manager.getNetworkCapabilities(network);
      LinkProperties l = manager.getLinkProperties(network);
      if (!network.equals(manager.getActiveNetwork())
          || c == null
          || l == null
          || !c.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
          || c.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return false;
      for (LinkAddress a : l.getLinkAddresses())
        if (a.getAddress().getHostAddress().equals(ip) && a.getPrefixLength() == prefix)
          return true;
      return false;
    }
  }

  static Wifi wifi(Context context) {
    ConnectivityManager manager = context.getSystemService(ConnectivityManager.class);
    if (manager == null) return null;
    Network network = manager.getActiveNetwork();
    if (network == null) return null;
    NetworkCapabilities cap = manager.getNetworkCapabilities(network);
    LinkProperties props = manager.getLinkProperties(network);
    if (cap == null
        || props == null
        || !cap.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)
        || cap.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return null;
    for (LinkAddress a : props.getLinkAddresses())
      if (a.getAddress() instanceof Inet4Address
          && !a.getAddress().isLoopbackAddress()
          && a.getPrefixLength() >= 16
          && a.getPrefixLength() <= 30)
        return new Wifi(manager, network, a.getAddress().getHostAddress(), a.getPrefixLength());
    return null;
  }

  public static boolean networkReady() {
    try {
      Wifi w = binding;
      return instance != null
          && w != null
          && w.ready()
          && instance.getSystemService(NotificationManager.class).areNotificationsEnabled();
    } catch (RuntimeException e) {
      return false;
    }
  }

  static File directory(Context context) {
    return new File(context.getFilesDir(), "planner-laptop-tls");
  }

  static boolean configured(Context context, Wifi w) {
    if (w == null) return false;
    try {
      File d = directory(context);
      if (!new String(
                  Files.readAllBytes(new File(d, "address").toPath()), StandardCharsets.US_ASCII)
              .equals(w.ip)
          || !new File(d, "server.key").isFile()) return false;
      try (InputStream in = new FileInputStream(new File(d, "server.pem"))) {
        X509Certificate c =
            (X509Certificate) CertificateFactory.getInstance("X.509").generateCertificate(in);
        c.checkValidity();
        return c.getNotAfter().getTime() > System.currentTimeMillis() + 3600000;
      }
    } catch (Exception e) {
      return false;
    }
  }

  static byte[] publicCertificate(Context context) throws IOException {
    return Files.readAllBytes(new File(directory(context), "mnml-laptop-ca.cer").toPath());
  }

  static JSONObject status(Context context) {
    JSONObject result = new JSONObject();
    try {
      Wifi w = wifi(context);
      boolean configured = configured(context, w);
      result.put("wifi", w != null);
      result.put("address", w == null ? "" : w.ip);
      result.put("configured", configured);
      if (configured)
        result.put("certificate", LaptopCertificate.fingerprint(publicCertificate(context)));
      result.put("starting", starting);
      result.put("error", error);
      LaptopSession service = instance;
      if (service != null && !starting) {
        JSONObject runtime = service.runtimeStatus;
        for (java.util.Iterator<String> it = runtime.keys(); it.hasNext(); ) {
          String k = it.next();
          result.put(k, runtime.get(k));
        }
      }
    } catch (Exception e) {
      try {
        result.put("error", "Laptop status unavailable");
      } catch (Exception ignored) {
      }
    }
    return result;
  }

  static void provision(Context context) throws Exception {
    if (instance != null || starting) throw new IllegalStateException("Disconnect first");
    Wifi w = wifi(context);
    if (w == null) throw new IllegalStateException("Connect to Wi-Fi first");
    LaptopCertificate.save(directory(context), LaptopCertificate.generate(w.ip), w.ip);
    error = "";
  }

  static void start(Context context) {
    if (!context.getSystemService(NotificationManager.class).areNotificationsEnabled())
      throw new IllegalStateException("Enable notifications before connecting a laptop");
    if (instance != null || starting)
      throw new IllegalStateException("Laptop session already exists");
    Wifi w = wifi(context);
    if (!configured(context, w))
      throw new IllegalStateException("Provision and trust the certificate first");
    starting = true;
    error = "";
    requested = java.util.UUID.randomUUID().toString();
    try {
      context.startForegroundService(
          new Intent(context, LaptopSession.class)
              .setAction("start")
              .putExtra("request", requested));
    } catch (RuntimeException e) {
      starting = false;
      requested = "";
      throw e;
    }
  }

  static void disconnect(Context context) {
    LaptopSession service = instance;
    if (service != null) service.finish("Disconnected");
    else {
      starting = false;
      requested = "";
      context.stopService(new Intent(context, LaptopSession.class));
    }
  }

  static void approve(Context context, String challenge, String code) throws Exception {
    LaptopSession service = instance;
    LaptopRuntimeLease active = service == null ? null : service.lease;
    if (active == null || starting || !networkReady())
      throw new IllegalStateException("Pairing unavailable");
    active.approve(challenge, code);
    if (instance == service) service.runtimeStatus = active.status();
  }

  @Override
  public IBinder onBind(Intent intent) {
    return null;
  }

  @Override
  public int onStartCommand(Intent intent, int flags, int id) {
    if (intent == null || "stop".equals(intent.getAction())) {
      finish("Disconnected");
      return START_NOT_STICKY;
    }
    if (instance != null) return START_NOT_STICKY;
    if (!starting || !requested.equals(intent.getStringExtra("request"))) {
      stopSelf();
      return START_NOT_STICKY;
    }
    final String request = requested;
    instance = this;
    NotificationManager manager = getSystemService(NotificationManager.class);
    manager.createNotificationChannel(
        new NotificationChannel(
            CHANNEL, "Planner laptop connection", NotificationManager.IMPORTANCE_LOW));
    startForeground(NOTICE, notice("Preparing secure laptop connection"));
    worker.execute(
        () -> {
          try {
            Wifi w = wifi(this);
            if (!configured(this, w) || !owns(request))
              throw new IOException("Wi-Fi or certificate changed");
            binding = w;
            LaptopRuntimeLease active =
                new LaptopRuntimeLease(
                    this,
                    w,
                    () -> owns(request) && binding == w && networkReady(),
                    () ->
                        main.post(
                            () -> {
                              if (owns(request)) finish("Runtime disconnected");
                            }));
            lease = active;
            active.start();
            if (!owns(request)) {
              releaseLease();
              return;
            }
            runtimeStatus = active.status();
            main.post(
                () -> {
                  if (owns(request)) {
                    starting = false;
                    main.post(check);
                  }
                });
          } catch (Exception e) {
            releaseLease();
            main.post(
                () -> {
                  if (owns(request)) finish("Unable to start secure listener");
                });
          }
        });
    return START_NOT_STICKY;
  }

  private boolean owns(String request) {
    return instance == this && request.equals(requested);
  }

  private Notification notice(String label) {
    PendingIntent stop =
        PendingIntent.getService(
            this,
            18771,
            new Intent(this, LaptopSession.class).setAction("stop"),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    PendingIntent open =
        PendingIntent.getActivity(
            this,
            18772,
            new Intent(this, MainActivity.class).setData(Uri.parse("pea-laptop:settings")),
            PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    return new Notification.Builder(this, CHANNEL)
        .setSmallIcon(android.R.drawable.stat_sys_upload_done)
        .setContentTitle("mnml · Laptop")
        .setContentText(label)
        .setOngoing(true)
        .setContentIntent(open)
        .addAction(new Notification.Action.Builder(null, "Disconnect", stop).build())
        .build();
  }

  private final Runnable check =
      new Runnable() {
        public void run() {
          final String request = requested;
          if (!owns(request)) return;
          worker.execute(
              () -> {
                try {
                  LaptopRuntimeLease active = lease;
                  if (active == null || !owns(request)) return;
                  JSONObject s = active.status();
                  runtimeStatus = s;
                  String state = s.optString("state");
                  if (!networkReady() || state.equals("off")) {
                    main.post(
                        () -> {
                          if (owns(request)) finish("Session ended");
                        });
                    return;
                  }
                  main.post(
                      () -> {
                        if (!owns(request)) return;
                        getSystemService(NotificationManager.class)
                            .notify(
                                NOTICE,
                                notice(
                                    state.equals("connected")
                                        ? "Connected · " + s.optInt("remaining") + " s remaining"
                                        : "Waiting for laptop pairing"));
                        main.postDelayed(check, 1000);
                      });
                } catch (Exception e) {
                  main.post(
                      () -> {
                        if (owns(request)) finish("Session ended");
                      });
                }
              });
        }
      };

  private void finish(String reason) {
    error = reason;
    binding = null;
    starting = false;
    requested = "";
    main.removeCallbacks(check);
    // Revoke admission synchronously, then drain the runtime lease on its worker.
    LaptopRuntimeLease active = lease;
    if (active != null) active.revoke();
    instance = null;
    worker.execute(this::releaseLease);
    stopForeground(STOP_FOREGROUND_REMOVE);
    stopSelf();
  }

  private void releaseLease() {
    LaptopRuntimeLease active = lease;
    lease = null;
    if (active != null) active.close();
    runtimeStatus = new JSONObject();
  }

  @Override
  public void onDestroy() {
    if (instance == this) {
      binding = null;
      starting = false;
      requested = "";
      instance = null;
      main.removeCallbacks(check);
      LaptopRuntimeLease active = lease;
      if (active != null) active.revoke();
      worker.execute(this::releaseLease);
    }
    super.onDestroy();
  }
}
