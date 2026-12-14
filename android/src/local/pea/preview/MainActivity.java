package local.pea.preview;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.nfc.NdefMessage;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.util.Base64;
import android.view.WindowInsets;
import android.webkit.ConsoleMessage;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.JsPromptResult;
import android.webkit.JsResult;
import android.webkit.PermissionRequest;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.Toast;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import org.json.JSONObject;

public final class MainActivity extends Activity {
  static final String ORIGIN = "http://127.0.0.1:" + BuildConfig.RUNTIME_PORT;

  private void armNativeHomeReminder() {
    if (!BuildConfig.RUNTIME_PILOT) return;
    NativeSchedule.Plan plan =
        NativeSchedule.plan(
            new java.io.File(getFilesDir(), "pea-data"),
            AndroidSystem.notificationsAllowed(),
            System.currentTimeMillis() / 1000);
    ui.post(
        () -> {
          if (!isDestroyed() && nativeHome && web == null && resumed) {
            AndroidSystem.nativeHomeTimer(true);
            AndroidSystem.foregroundDeadline(plan.reminder);
          }
        });
  }

  private volatile String currentPath = "";
  private CaptureAdmission notesCapture = new CaptureAdmission();
  private static final String NOTES_CAPTURE = "mnml.quick_capture";

  private void publishNotesShortcut() {
    try {
      android.content.pm.ShortcutManager manager =
          getSystemService(android.content.pm.ShortcutManager.class);
      if (manager == null
          || manager.getDynamicShortcuts().stream().anyMatch(x -> "quick-note".equals(x.getId())))
        return;
      Intent capture = new Intent(this, MainActivity.class).setAction(NOTES_CAPTURE);
      android.content.pm.ShortcutInfo item =
          new android.content.pm.ShortcutInfo.Builder(this, "quick-note")
              .setShortLabel(getString(R.string.quick_note))
              .setLongLabel(getString(R.string.new_note))
              .setIntent(capture)
              .setIcon(android.graphics.drawable.Icon.createWithResource(this, R.mipmap.mnml_icon))
              .build();
      manager.addDynamicShortcuts(Collections.singletonList(item));
    } catch (RuntimeException e) {
      AppDiagnostics.warn("Notes shortcut unavailable", e);
    }
  }

  private final NotesSelection notesSelection = new NotesSelection();

  private android.view.ActionMode.Callback notesSelectionCallback(
      WebView owner, android.view.ActionMode.Callback delegate) {
    return notesSelection.wrap(
        this, owner, delegate, () -> owner == web && resumed && onPage("/planner/edit/"));
  }

  private String currentTheme = "dark", currentLanguage = "en";
  private int dialogBackground = ThemeContract.DARK_BG,
      dialogForeground = Color.WHITE,
      dialogAccent = ThemeContract.DARK_ACCENT;
  private boolean backPending;
  private android.window.OnBackInvokedCallback backCallback;
  private String pendingPath, lastTrustedPage = "/", rendererRecoveryPath;
  private static long lastRendererRecovery;
  private volatile boolean rendererRecovering;
  private final Handler ui = new Handler(Looper.getMainLooper());
  private final RuntimeLeaseController runtime =
      new RuntimeLeaseController(this, ui, this::runtimeDisconnected);
  private volatile WebView web;
  private FrameLayout shellRoot;
  private NativeLauncher nativeLauncher;
  private boolean nativeHome, runtimeReady, launcherPageReady;
  // Keep the native launcher over the WebView until the initial Notes list
  // has finished its layout, font loading and scroll-anchor restoration.
  private boolean plannerEntryCover;
  private Runnable plannerEntryFallback;

  private void releasePlannerEntryCover() {
    if (plannerEntryFallback != null) {
      ui.removeCallbacks(plannerEntryFallback);
      plannerEntryFallback = null;
    }
    if (!plannerEntryCover) return;
    plannerEntryCover = false;
    if (!nativeHome) nativeLauncher.release();
  }

  private void revealPlannerEntry(WebView candidate, long generation) {
    if (!plannerEntryCover
        || candidate != web
        || generation != webGeneration
        || !onPage("/planner/")
        || rendererRecovering) return;
    candidate.postVisualStateCallback(
        generation,
        new WebView.VisualStateCallback() {
          @Override
          public void onComplete(long requestId) {
            if (plannerEntryCover
                && candidate == web
                && generation == webGeneration
                && onPage("/planner/")
                && !rendererRecovering) releasePlannerEntryCover();
          }
        });
  }

  private long runtimeAttempt;
  private boolean runtimeConnecting, runtimeLost;
  private long lastRuntimeReconnect;
  private android.widget.Button runtimeRetry;
  private android.view.View startupRecovery;
  // Verification-only fault injection at the real cookie completion boundary.
  static volatile boolean verificationRejectCookie;
  private int launcherScroll;
  // Reclaim only a fully committed home document, never a live editor.
  private static final long HOME_RECLAIM_MS = 5000;
  private volatile String launcherSession = "";
  private boolean sessionRestorePending;
  private final Runnable reclaimHome = this::reclaimHome;
  private final HomeReclaimAttempt homeSnapshot = new HomeReclaimAttempt();
  private static final long SNAPSHOT_TIMEOUT_MS = 4000, SNAPSHOT_RETRY_MS = 1000;
  private volatile long webGeneration, bridgeLifecycle;
  private Runnable snapshotTimeout;

  private volatile boolean resumed;
  private int notesAwake;
  private final NfcController nfc =
      new NfcController(
          this,
          ui,
          new NfcController.Host() {
            public boolean resumed() {
              return MainActivity.this.resumed;
            }

            public String path() {
              return currentPath;
            }

            public boolean onPage(String path) {
              return MainActivity.this.onPage(path);
            }

            public WebView web() {
              return MainActivity.this.web;
            }

            public MeshRadio mesh() {
              return meshRadio;
            }
          });
  private final MediaAccessController mediaAccess =
      new MediaAccessController(
          this,
          new MediaAccessController.Host() {
            public boolean current(WebView view) {
              return view != null && view == web && !rendererRecovering;
            }

            public boolean resumed() {
              return MainActivity.this.resumed;
            }

            public boolean validPage() {
              return MainActivity.this.validPage();
            }

            public boolean capturePage() {
              return MainActivity.this.capturePage();
            }

            public boolean trusted(Uri uri) {
              return MainActivity.this.trusted(uri);
            }

            public boolean onPage(String path) {
              return MainActivity.this.onPage(path);
            }

            public long generation() {
              return webGeneration;
            }

            public NativeCapture capture() {
              return capture;
            }
          });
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
  private final RssPlaybackController rssPlayback =
      new RssPlaybackController(
          this,
          ui,
          new RssPlaybackController.Host() {
            public boolean active() {
              return resumed && onPage("/rss/article/");
            }

            public WebView web() {
              return MainActivity.this.web;
            }

            public RuntimeClient runtime() {
              return runtime.current();
            }

            public int background() {
              return dialogBackground;
            }

            public int foreground() {
              return dialogForeground;
            }

            public int accent() {
              return dialogAccent;
            }

            public boolean italian() {
              return "it".equals(currentLanguage);
            }
          });

  private void stopRssStream() {
    rssPlayback.close();
  }

  private boolean morseAwake;

  private void stopMorse() {
    if (morse != null) morse.stop();
    if (morseAudio != null) morseAudio.stop();
    if (morseAwake) {
      morseAwake = false;
      if (notesAwake == 0 && !heartAwake)
        getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
  }

  private static final String MESH_NOTIFICATION_CHANNEL = "communicator_direct";
  private static final int MESH_NOTIFICATION_ID = 7106;
  private String meshVisibleRoom = "";

  private boolean meshNotificationsAllowed() {
    android.app.NotificationManager nm = getSystemService(android.app.NotificationManager.class);
    return nm != null
        && nm.areNotificationsEnabled()
        && (android.os.Build.VERSION.SDK_INT < 33
            || checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED);
  }

  private void clearMeshNotification() {
    android.app.NotificationManager nm = getSystemService(android.app.NotificationManager.class);
    if (nm != null) nm.cancel(MESH_NOTIFICATION_ID);
  }

  private void notifyMeshDirect() {
    if (!resumed || !meshNotificationsAllowed()) return;
    android.app.NotificationManager nm = getSystemService(android.app.NotificationManager.class);
    String title = "it".equals(currentLanguage) ? "Nuovo messaggio privato" : "New direct message";
    android.app.NotificationChannel channel =
        new android.app.NotificationChannel(
            MESH_NOTIFICATION_CHANNEL, "Comms", android.app.NotificationManager.IMPORTANCE_DEFAULT);
    channel.setShowBadge(false);
    channel.setLockscreenVisibility(android.app.Notification.VISIBILITY_SECRET);
    nm.createNotificationChannel(channel);
    android.app.Notification notification =
        new android.app.Notification.Builder(this, MESH_NOTIFICATION_CHANNEL)
            .setSmallIcon(R.drawable.mnml_dot)
            .setContentTitle(title)
            .setVisibility(android.app.Notification.VISIBILITY_SECRET)
            .setLocalOnly(true)
            .setShowWhen(false)
            .setOnlyAlertOnce(false)
            .setAutoCancel(true)
            .setTimeoutAfter(60000L)
            .build();
    try {
      nm.notify(MESH_NOTIFICATION_ID, notification);
    } catch (SecurityException ignored) {
    }
  }

  private static final int MESH_PICK = 26, MESH_CAPTURE_PERMISSION = 27;
  private static final int MESH_ENABLE_BLUETOOTH = 30;
  private boolean meshHandoff, meshHandoffResult;
  private long meshHandoffEpoch, meshHandoffUntil;
  private int meshHandoffToken;
  private String meshHandoffKind = "";
  private Uri meshPicked;
  private boolean meshCaptureGranted;

  private boolean meshHandoffValid() {
    return meshHandoff && android.os.SystemClock.elapsedRealtime() < meshHandoffUntil;
  }

  private void beginMeshHandoff(int token, String kind) {
    meshHandoff = true;
    meshHandoffResult = false;
    meshHandoffToken = token;
    meshHandoffKind = kind;
    meshPicked = null;
    meshHandoffUntil = android.os.SystemClock.elapsedRealtime() + 60000;
    final long generation = ++meshHandoffEpoch;
    meshRadio.suspendForPicker();
    nfc.stop(false);
    ui.postDelayed(
        () -> {
          if (meshHandoff && meshHandoffEpoch == generation) {
            meshRadio.stop();
            meshPicked = null;
          }
        },
        60000);
  }

  private void finishMeshHandoff() {
    if (!resumed || !meshHandoff || !meshHandoffResult) return;
    final boolean valid = meshHandoffValid() && onPage("/tools/") && meshRadio.foreground();
    final int token = meshHandoffToken;
    final long generation = meshHandoffEpoch;
    final String kind = meshHandoffKind;
    final Uri uri = meshPicked;
    final boolean granted = meshCaptureGranted;
    meshHandoff = false;
    meshHandoffResult = false;
    meshPicked = null;
    meshHandoffKind = "";
    if (!valid) {
      meshRadio.stop();
      web.evaluateJavascript("window.peaMeshForeground&&window.peaMeshForeground(false)", null);
      return;
    }
    meshRadio.resumeAfterPicker();
    if (!kind.startsWith("pick:")) {
      web.evaluateJavascript(
          "window.peaMeshCaptureReady&&window.peaMeshCaptureReady("
              + token
              + ","
              + JSONObject.quote(kind)
              + ","
              + granted
              + ")",
          null);
      return;
    }
    if (uri == null) {
      meshAttachmentResult(token, generation, "", "", "");
      return;
    }
    new Thread(
            () -> {
              String mime = "", encoded = "", error = "";
              try {
                String type = getContentResolver().getType(uri);
                if (type == null) throw new IOException();
                if (type.startsWith("image/") && kind.equals("pick:image")) {
                  android.graphics.BitmapFactory.Options bounds =
                      new android.graphics.BitmapFactory.Options();
                  bounds.inJustDecodeBounds = true;
                  try (InputStream in = getContentResolver().openInputStream(uri)) {
                    android.graphics.BitmapFactory.decodeStream(in, null, bounds);
                  }
                  if (bounds.outWidth < 1
                      || bounds.outHeight < 1
                      || bounds.outWidth > 20000
                      || bounds.outHeight > 20000) throw new IOException();
                  android.graphics.BitmapFactory.Options opts =
                      new android.graphics.BitmapFactory.Options();
                  opts.inSampleSize = 1;
                  while (Math.max(bounds.outWidth, bounds.outHeight) / opts.inSampleSize > 768)
                    opts.inSampleSize *= 2;
                  android.graphics.Bitmap bitmap;
                  try (InputStream in = getContentResolver().openInputStream(uri)) {
                    bitmap = android.graphics.BitmapFactory.decodeStream(in, null, opts);
                  }
                  if (bitmap == null) throw new IOException();
                  byte[] data = null;
                  try {
                    for (int quality = 75; quality >= 15; quality -= 15) {
                      ByteArrayOutputStream out = new ByteArrayOutputStream();
                      if (!bitmap.compress(
                          android.graphics.Bitmap.CompressFormat.JPEG, quality, out))
                        throw new IOException();
                      data = out.toByteArray();
                      if (data.length <= MeshRooms.MAX_MEDIA) break;
                      Arrays.fill(data, (byte) 0);
                      data = null;
                    }
                    if (data == null) throw new IOException();
                    mime = "image/jpeg";
                    encoded = Base64.encodeToString(data, Base64.NO_WRAP);
                  } finally {
                    bitmap.recycle();
                    if (data != null) Arrays.fill(data, (byte) 0);
                  }
                } else if (type.startsWith(kind.substring(5) + "/")) {
                  if ("audio/x-wav".equals(type)) type = "audio/wav";
                  if (!Arrays.asList(MeshRooms.MIME).contains(type)) throw new IOException();
                  byte[] data;
                  try (InputStream in = getContentResolver().openInputStream(uri)) {
                    if (in == null) throw new IOException();
                    data = MeshProtocol.bounded(in, MeshRooms.MAX_MEDIA);
                  }
                  try {
                    if (!MeshRooms.Content.matches(
                        Arrays.asList(MeshRooms.MIME).indexOf(type), data)) throw new IOException();
                    mime = type;
                    encoded = Base64.encodeToString(data, Base64.NO_WRAP);
                  } finally {
                    Arrays.fill(data, (byte) 0);
                  }
                } else throw new IOException();
              } catch (Exception e) {
                error = "Attachment unavailable";
                mime = "";
                encoded = "";
              }
              final String m = mime, b = encoded, e = error;
              ui.post(() -> meshAttachmentResult(token, generation, m, b, e));
            },
            "mnml-attachment-read")
        .start();
  }

  private void meshAttachmentResult(
      int token, long generation, String mime, String data, String error) {
    if (resumed && meshHandoffEpoch == generation && onPage("/tools/") && meshRadio.foreground())
      web.evaluateJavascript(
          "window.peaMeshAttachment&&window.peaMeshAttachment("
              + token
              + ","
              + JSONObject.quote(mime)
              + ","
              + JSONObject.quote(data)
              + ","
              + JSONObject.quote(error)
              + ")",
          null);
  }

  private boolean meshPrivacy;
  private final PlannerFingerprint fingerprint = new PlannerFingerprint(this);
  private final OfflineNarration speech = new OfflineNarration();

  /** Apply both foreground privacy owners so one cannot clear the other's protection. */
  private void setMeshPrivacy(boolean enabled) {
    meshPrivacy = enabled;
    updateCapturePolicy();
  }

  /** Exclude protected content from screen capture and the recent-apps preview. */
  void updateCapturePolicy() {
    if (meshPrivacy || fingerprint.secure()) getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
    else getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_SECURE);
  }

  @Override
  public void onCreate(Bundle state) {
    super.onCreate(state);
    AndroidSystem.initialize(this);
    Object retained = getLastNonConfigurationInstance();
    if (retained instanceof CaptureAdmission) notesCapture = (CaptureAdmission) retained;
    if (state == null) {
      pendingPath = intentPath(getIntent());
      if (pendingPath != null) rememberAcceptedIntent(getIntent());
    } else {
      // The original launch Intent may still contain previously delivered
      // text. Saved state never re-admits it. Only a live retained slot
      // can reopen a capture which has not yet reached the editor.
      String restored = state.getString("mnml.rendererRecovery");
      if (restored == null) restored = state.getString("mnml.safeRoute");
      if (restored != null) {
        String canonical = RouteTable.canonical(restored);
        if (!canonical.equals(restored)) restored = RendererRecoveryPlan.recreationRoute(canonical);
      }
      if (notesCapture.pending()) pendingPath = "/planner/edit/?capture=1";
      else if (restored != null && page(Uri.parse(ORIGIN + restored)))
        pendingPath = "/".equals(restored) ? null : restored;
      setIntent(new Intent(Intent.ACTION_MAIN));
    }
    ui.post(this::publishNotesShortcut);
    nativeLauncher =
        new NativeLauncher(
            this,
            new NativeLauncher.Actions() {
              public void open(String route) {
                openRoute(route);
              }

              public void changed() {
                refreshNativeHome();
              }
            });
    getWindow().setStatusBarColor(Color.BLACK);
    getWindow().setNavigationBarColor(Color.BLACK);
    shellRoot = new FrameLayout(this);
    shellRoot.setBackgroundColor(dialogBackground);
    shellRoot.setOnApplyWindowInsetsListener(
        (view, insets) -> {
          if (android.os.Build.VERSION.SDK_INT >= 30) {
            android.graphics.Insets bars =
                insets.getInsets(
                    WindowInsets.Type.systemBars()
                        | WindowInsets.Type.displayCutout()
                        | WindowInsets.Type.ime());
            view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
            return WindowInsets.CONSUMED;
          }
          return insets;
        });
    if (android.os.Build.VERSION.SDK_INT >= 30) getWindow().setDecorFitsSystemWindows(false);
    setContentView(shellRoot);
    shellRoot.requestApplyInsets();
    if (android.os.Build.VERSION.SDK_INT >= 33) {
      backCallback = this::navigateBack;
      getOnBackInvokedDispatcher()
          .registerOnBackInvokedCallback(
              android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, backCallback);
    }
    if (pendingPath == null && nativeLauncher.canStart()) showNativeHome();
    else initWeb();
  }

  private void applyNativePalette() {
    currentTheme = nativeLauncher.light() ? "light" : "dark";
    currentLanguage = nativeLauncher.language();
    dialogBackground = nativeLauncher.background();
    dialogForeground = nativeLauncher.light() ? Color.BLACK : Color.WHITE;
    dialogAccent = nativeLauncher.accent();
    shellRoot.setBackgroundColor(dialogBackground);
    getWindow().setStatusBarColor(dialogBackground);
    getWindow().setNavigationBarColor(dialogBackground);
    if (android.os.Build.VERSION.SDK_INT >= 30) {
      android.view.WindowInsetsController controller = getWindow().getInsetsController();
      if (controller != null) {
        int mask =
            android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
        controller.setSystemBarsAppearance(nativeLauncher.light() ? mask : 0, mask);
      }
    } else
      getWindow()
          .getDecorView()
          .setSystemUiVisibility(
              nativeLauncher.light()
                  ? android.view.View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR
                      | android.view.View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR
                  : 0);
  }

  /** Release sensitive Planner state when returning to the native launcher. */
  private void showNativeHome() {
    if (rendererRecovering || isDestroyed() || nativeHome) return;
    releasePlannerEntryCover();
    nativeHome = true;
    speech.stop();
    fingerprint.leave(web);
    updateCapturePolicy();
    currentPath = "/";
    lastTrustedPage = "/";
    if (web != null) {
      web.setVisibility(android.view.View.GONE);
      web.onPause();
    }
    applyNativePalette();
    shellRoot.addView(nativeLauncher.build(), new FrameLayout.LayoutParams(-1, -1));
    nativeLauncher.restoreScroll(launcherScroll);
    scheduleHomeReclaim();
  }

  private void refreshNativeHome() {
    if (!nativeHome) return;
    launcherScroll = nativeLauncher.scrollY();
    applyNativePalette();
    shellRoot.addView(nativeLauncher.build(), new FrameLayout.LayoutParams(-1, -1));
    nativeLauncher.restoreScroll(launcherScroll);
  }

  private void invalidateHomeSnapshot() {
    ui.removeCallbacks(reclaimHome);
    if (snapshotTimeout != null) {
      ui.removeCallbacks(snapshotTimeout);
      snapshotTimeout = null;
    }
    homeSnapshot.reset();
  }

  private void scheduleHomeReclaim() {
    ui.removeCallbacks(reclaimHome);
    if (nativeHome
        && web != null
        && launcherPageReady
        && !homeSnapshot.pending()
        && homeSnapshot.retry()) ui.postDelayed(reclaimHome, HOME_RECLAIM_MS);
  }

  private void retryHomeSnapshot(WebView candidate, long generation, String reason) {
    // No user content or session-storage values in diagnostics.
    AppDiagnostics.warn("Home snapshot " + reason);
    if (candidate == web
        && generation == webGeneration
        && nativeHome
        && launcherPageReady
        && !isDestroyed()
        && homeSnapshot.retry()) {
      ui.removeCallbacks(reclaimHome);
      ui.postDelayed(reclaimHome, SNAPSHOT_RETRY_MS);
    }
  }

  private boolean homeReclaimSafe(WebView candidate) {
    return candidate != null
        && candidate == web
        && nativeHome
        && launcherPageReady
        && onPage("/")
        && (runtimeReady || BuildConfig.RUNTIME_PILOT && runtimeLost && !runtimeConnecting)
        && !rendererRecovering
        && !isDestroyed()
        && !backPending
        && !mediaAccess.busy()
        && !meshHandoff
        && (export == null || !export.busy())
        && (capture == null || !capture.busy());
  }

  private void reclaimHome() {
    final WebView candidate = web;
    if (!homeReclaimSafe(candidate)) {
      scheduleHomeReclaim();
      return;
    }
    final long generation = webGeneration;
    final long ticket = homeSnapshot.begin();
    if (ticket == 0) return;
    ui.removeCallbacks(reclaimHome);
    snapshotTimeout =
        () -> {
          if (!homeSnapshot.finish(ticket)) return;
          snapshotTimeout = null;
          retryHomeSnapshot(candidate, generation, "timeout");
        };
    ui.postDelayed(snapshotTimeout, SNAPSHOT_TIMEOUT_MS);
    // Only committed home navigation metadata crosses the lifecycle
    // boundary. Never destroy the WebView on invalid/missing snapshots.
    try {
      candidate.evaluateJavascript(
          LauncherSessionSnapshot.captureScript(),
          encoded -> {
            if (!homeSnapshot.finish(ticket)) return;
            if (snapshotTimeout != null) {
              ui.removeCallbacks(snapshotTimeout);
              snapshotTimeout = null;
            }
            if (generation != webGeneration || candidate != web) return;
            if (!homeReclaimSafe(candidate)) {
              retryHomeSnapshot(candidate, generation, "busy");
              return;
            }
            try {
              launcherSession = LauncherSessionSnapshot.decode(encoded);
              sessionRestorePending = true;
            } catch (Exception e) {
              retryHomeSnapshot(candidate, generation, "invalid");
              return;
            }
            releaseHomeWeb(candidate);
          });
    } catch (RuntimeException failure) {
      if (homeSnapshot.finish(ticket)) {
        if (snapshotTimeout != null) {
          ui.removeCallbacks(snapshotTimeout);
          snapshotTimeout = null;
        }
        retryHomeSnapshot(candidate, generation, "unavailable");
      }
    }
  }

  private void releaseHomeWeb(WebView candidate) {
    if (!homeReclaimSafe(candidate)) return;
    invalidateHomeSnapshot();
    webGeneration++;
    runtimeAttempt++;
    runtimeConnecting = false;
    runtimeLost = false;
    clearRuntimeRetry();
    runtimeReady = false;
    launcherPageReady = false;
    web = null;
    candidate.removeJavascriptInterface("PeaNative");
    if (candidate.getParent() instanceof android.view.ViewGroup)
      ((android.view.ViewGroup) candidate.getParent()).removeView(candidate);
    candidate.destroy();
    // Navigation already stopped all hardware. Keep inactive helper
    // instances until Activity destruction, so a late callback cannot
    // target a newly allocated helper or race with a native file copy.
    stopRssStream();
    stopMorse();
    stopHeart();
    nfc.stop(false);
    if (BuildConfig.RUNTIME_PILOT) {
      RuntimeClient client = runtime.current();
      if (client != null)
        drainRuntimeLease(client, runtimeAttempt, RuntimeClient.nextStateSequence());
      else new Thread(this::armNativeHomeReminder, "mnml-home-reminder").start();
    }
  }

  private void drainRuntimeLease(RuntimeClient client, long attempt, long sequence) {
    runtime.drain(
        client,
        sequence,
        () ->
            attempt == runtimeAttempt
                && web == null
                && nativeHome
                && !isDestroyed()
                && !isFinishing(),
        () -> new Thread(this::armNativeHomeReminder, "mnml-home-reminder").start());
  }

  private void hideNativeHome() {
    if (!nativeHome) return;
    invalidateHomeSnapshot();
    webGeneration++;
    if (BuildConfig.RUNTIME_PILOT) AndroidSystem.nativeHomeTimer(false);
    launcherScroll = nativeLauncher.scrollY();
    nativeHome = false;
    if (plannerEntryCover) nativeLauncher.freezeForTransition();
    else nativeLauncher.release();
    if (web != null) {
      web.setBackgroundColor(dialogBackground);
      web.setVisibility(
          plannerEntryCover ? android.view.View.VISIBLE : android.view.View.INVISIBLE);
      if (resumed) web.onResume();
    }
  }

  private void openRoute(String path) {
    if (!page(Uri.parse(ORIGIN + path)) || rendererRecovering || isDestroyed()) return;
    if (plannerEntryCover) {
      if ("/planner/".equals(Uri.parse(path).getPath())) return;
      releasePlannerEntryCover();
    }
    plannerEntryCover = nativeHome && "/planner/".equals(Uri.parse(path).getPath());
    hideNativeHome();
    pendingPath = path;
    if (web == null) initWeb();
    else if (runtimeReady) {
      pendingPath = null;
      web.loadUrl(ORIGIN + path);
    } else if (!runtimeConnecting) connectWebRuntime();
  }

  @Override
  public void onConfigurationChanged(android.content.res.Configuration config) {
    super.onConfigurationChanged(config);
    if (nativeHome) refreshNativeHome();
  }

  /** Create the trusted renderer and scope native capabilities to each committed route. */
  private void initWeb() {
    if (web != null || isDestroyed() || rendererRecovering) return;
    webGeneration++;
    if (export == null) {
      export = new NativeExport(this);
      capture = new NativeCapture(this);
      tetrisTilt = new TetrisTilt(this);
      diceShake = new DiceShake(this);
      monitorSensors = new MonitorSensors(this);
      monitorInstruments = new MonitorInstruments(this);
      measurementCamera = new MeasurementCamera(this);
      heartCapture = new HeartCapture(this);
      meshRadio = new MeshRadio(this);
      morse = new MorseLight(this);
      morseAudio = new MorseAudio(this);
    }
    web =
        new WebView(this) {
          @Override
          public android.view.ActionMode startActionMode(
              android.view.ActionMode.Callback callback) {
            return super.startActionMode(notesSelectionCallback(this, callback));
          }

          @Override
          public android.view.ActionMode startActionMode(
              android.view.ActionMode.Callback callback, int type) {
            return super.startActionMode(notesSelectionCallback(this, callback), type);
          }

          @Override
          public android.view.inputmethod.InputConnection onCreateInputConnection(
              android.view.inputmethod.EditorInfo attrs) {
            android.view.inputmethod.InputConnection connection =
                super.onCreateInputConnection(attrs);
            if (meshPrivacy && attrs != null)
              attrs.imeOptions |=
                  android.view.inputmethod.EditorInfo.IME_FLAG_NO_PERSONALIZED_LEARNING;
            if (connection != null && onPage("/planner/edit/")) {
              WebView owner = this;
              return new android.view.inputmethod.InputConnectionWrapper(connection, false) {
                @Override
                public boolean performContextMenuAction(int id) {
                  if (id != android.R.id.selectAll || !"/planner/edit/".equals(currentPath))
                    return super.performContextMenuAction(id);
                  runOnUiThread(
                      () -> {
                        if (owner != web || !onPage("/planner/edit/")) return;
                        owner.evaluateJavascript(
                            "window.peaNotesSelectAll ? window.peaNotesSelectAll() : false",
                            result -> {
                              if (owner == web
                                  && onPage("/planner/edit/")
                                  && !"true".equals(result)) {
                                Handler handler = connection.getHandler();
                                if (handler != null)
                                  handler.post(() -> connection.performContextMenuAction(id));
                                else connection.performContextMenuAction(id);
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
    if (!sessionRestorePending) web.clearCache(true); // HTTP cache only; never clear user storage.
    web.setSaveEnabled(false);
    web.setImportantForAutofill(android.view.View.IMPORTANT_FOR_AUTOFILL_NO_EXCLUDE_DESCENDANTS);
    shellRoot.addView(web, 0, new FrameLayout.LayoutParams(-1, -1));
    nfc.initialize();

    WebView.setWebContentsDebuggingEnabled(false);
    WebSettings settings = web.getSettings();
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
    CookieManager.getInstance().setAcceptThirdPartyCookies(web, false);
    web.addJavascriptInterface(new Bridge(web), "PeaNative");
    web.setWebViewClient(
        new WebViewClient() {
          @Override
          public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            if (request.isForMainFrame() && page(request.getUrl())) return false;
            Uri uri = request.getUrl();
            if (request.isForMainFrame()
                && request.hasGesture()
                && !trusted(uri)
                && ("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))
                && uri.getHost() != null
                && uri.getUserInfo() == null) {
              showThemed(
                  dialogBuilder()
                      .setMessage(
                          local(
                                  "Open this link in your browser?",
                                  "Aprire questo link nel browser?")
                              + "\n"
                              + uri)
                      .setNegativeButton(local("Cancel", "Annulla"), null)
                      .setPositiveButton(
                          local("Open", "Apri"),
                          (dialog, which) -> {
                            try {
                              startActivity(new Intent(Intent.ACTION_VIEW, uri));
                            } catch (RuntimeException e) {
                              Toast.makeText(
                                      MainActivity.this,
                                      local("Browser unavailable", "Browser non disponibile"),
                                      Toast.LENGTH_SHORT)
                                  .show();
                            }
                          })
                      .create());
            }
            return true;
          }

          @Override
          public WebResourceResponse shouldInterceptRequest(
              WebView view, WebResourceRequest request) {
            return trusted(request.getUrl()) ? null : blocked(403, "Forbidden");
          }

          @Override
          public void doUpdateVisitedHistory(WebView view, String url, boolean reload) {
            if (view == web && url != null && page(Uri.parse(url)))
              lastTrustedPage = url.substring(ORIGIN.length());
          }

          @Override
          public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
            if (view != web) return true;
            recoverRenderer(view, detail.didCrash());
            return true;
          }

          /** Release the relock cover only when replaced pixels are ready. */
          @Override
          public void onPageCommitVisible(WebView view, String url) {
            if (view == web && !rendererRecovering) fingerprint.committed(view);
            if (view == web && !nativeHome && !rendererRecovering)
              view.setVisibility(android.view.View.VISIBLE);
          }

          @Override
          public void onPageFinished(WebView view, String url) {
            if (view != web || rendererRecovering) return;
            launcherPageReady =
                onPage("/") && trusted(Uri.parse(url)) && "/".equals(Uri.parse(url).getPath());
            if (launcherPageReady && nativeLauncher.synchronizedAppearance()) {
              showNativeHome();
              scheduleHomeReclaim();
            } else if (!nativeHome) view.setVisibility(android.view.View.VISIBLE);
            if (plannerEntryCover && onPage("/planner/")) {
              // A broken script must not trap the user behind the cover.
              // Ordinary successful entry releases via the visual callback.
              if (plannerEntryFallback != null) ui.removeCallbacks(plannerEntryFallback);
              final long generation = webGeneration;
              plannerEntryFallback =
                  () -> {
                    if (view == web && generation == webGeneration) releasePlannerEntryCover();
                  };
              ui.postDelayed(plannerEntryFallback, 5000);
            }
          }

          @Override
          public void onReceivedError(
              WebView view, WebResourceRequest request, android.webkit.WebResourceError error) {
            if (view == web && request.isForMainFrame()) releasePlannerEntryCover();
          }

          /** Cancel old prompts and discard grants whenever navigation leaves Planner. */
          @Override
          public void onPageStarted(WebView view, String url, android.graphics.Bitmap icon) {
            if (view != web) return;
            Uri next = url == null ? null : Uri.parse(url);
            fingerprint.navigating(web, next != null && page(next) && next.getPath().startsWith("/planner/"));
            if (resumed && fingerprint.suspended()) fingerprint.resume(web);
            if (plannerEntryCover && (url == null || !"/planner/".equals(Uri.parse(url).getPath())))
              releasePlannerEntryCover();
            notesSelection.reset();
            currentPath = "";
            backPending = false;
            invalidateHomeSnapshot();
            webGeneration++;
            launcherPageReady = false;
            if (nativeHome
                && url != null
                && page(Uri.parse(url))
                && !"/".equals(Uri.parse(url).getPath())) hideNativeHome();
            if (url != null && page(Uri.parse(url)))
              lastTrustedPage = url.substring(ORIGIN.length());
            export.cancelPreparation();
            mediaAccess.disarm();
            stopForegroundAcquisition();
            mediaAccess.cancelChooser();
            if (capture != null) capture.cancel();
            if (meshRadio != null) meshRadio.stop();
            clearMeshNotification();
            meshVisibleRoom = "";
            setMeshPrivacy(false);
            clearNotesAwake();
            currentPath = page(Uri.parse(url)) ? Uri.parse(url).getPath() : "";
            AndroidSystem.setNotesRecording(resumed && "/planner/edit/".equals(currentPath));
            runtime.updateState(resumed, resumed && "/planner/edit/".equals(currentPath));
            nfc.stop(false);
            mediaAccess.cancelPermission();
          }
        });
    final WebView chromeOwner = web;
    web.setWebChromeClient(
        new WebChromeClient() {
          @Override
          public boolean onConsoleMessage(ConsoleMessage message) {
            // Routine console output is not useful in production. Keep
            // a bounded error signal, never page text or URL parameters.
            if (message.messageLevel() == ConsoleMessage.MessageLevel.ERROR)
              AppDiagnostics.warn("WebView script/resource error");
            return true;
          }

          @Override
          public boolean onJsPrompt(
              WebView view, String url, String message, String value, JsPromptResult result) {
            if (view != web) {
              result.cancel();
              return true;
            }
            return jsPrompt(url, message, value, result);
          }

          @Override
          public boolean onJsConfirm(WebView view, String url, String message, JsResult result) {
            if (view != web) {
              result.cancel();
              return true;
            }
            return jsConfirm(url, message, result);
          }

          @Override
          public boolean onJsAlert(WebView view, String url, String message, JsResult result) {
            if (view != web || !trusted(Uri.parse(url))) {
              result.cancel();
              return true;
            }
            showThemed(
                dialogBuilder()
                    .setMessage(message)
                    .setPositiveButton(local("OK", "Conferma"), (d, w) -> result.confirm())
                    .setOnCancelListener(d -> result.confirm())
                    .create());
            return true;
          }

          @Override
          public boolean onJsBeforeUnload(
              WebView view, String url, String message, JsResult result) {
            if (view != web) {
              result.cancel();
              return true;
            }
            return jsConfirm(
                url,
                local(
                    "Leave this screen? Unsaved changes may be lost.",
                    "Uscire da questa schermata? Le modifiche non salvate potrebbero andare"
                        + " perse."),
                result);
          }

          @Override
          public boolean onShowFileChooser(
              WebView view, ValueCallback<Uri[]> cb, FileChooserParams params) {
            return mediaAccess.choose(view, cb, params);
          }

          @Override
          public void onPermissionRequest(PermissionRequest request) {
            mediaAccess.permission(chromeOwner, request);
          }

          @Override
          public void onPermissionRequestCanceled(PermissionRequest request) {
            mediaAccess.permissionCancelled(request);
          }
        });
    connectWebRuntime();
  }

  private void clearRuntimeRetry() {
    if (runtimeRetry != null) {
      shellRoot.removeView(runtimeRetry);
      runtimeRetry = null;
    }
    if (startupRecovery != null) {
      shellRoot.removeView(startupRecovery);
      startupRecovery = null;
    }
  }

  private void offerRuntimeRetry() {
    if (isDestroyed() || rendererRecovering || web == null) return;
    clearRuntimeRetry();
    runtimeRetry = new android.widget.Button(this);
    runtimeRetry.setText(
        local(
            "Local runtime unavailable. Tap to retry.",
            "Runtime locale non disponibile. Tocca per riprovare."));
    runtimeRetry.setOnClickListener(v -> connectWebRuntime());
    FrameLayout.LayoutParams lp = new FrameLayout.LayoutParams(-1, -2, android.view.Gravity.TOP);
    shellRoot.addView(runtimeRetry, lp);
  }

  private void runtimeDisconnected(RuntimeClient client) {
    if (!BuildConfig.RUNTIME_PILOT
        || client != runtime.current()
        || isDestroyed()
        || isFinishing()
        || rendererRecovering) return;
    runtimeAttempt++;
    runtimeConnecting = false;
    runtimeReady = false;
    runtimeLost = true;
    runtime.release();
    if (web == null || nativeHome) {
      scheduleHomeReclaim();
      return;
    }
    // One automatic attempt per 30 seconds; repeated failures require
    // a deliberate retry. Preserve the existing document and its drafts.
    long now = android.os.SystemClock.elapsedRealtime();
    if (resumed && (lastRuntimeReconnect == 0 || now - lastRuntimeReconnect >= 30000)) {
      lastRuntimeReconnect = now;
      connectWebRuntime();
    } else offerRuntimeRetry();
  }

  private boolean currentRuntimeAttempt(WebView candidate, RuntimeClient client, long attempt) {
    return web == candidate
        && candidate != null
        && attempt == runtimeAttempt
        && (!BuildConfig.RUNTIME_PILOT || client == runtime.current())
        && !isDestroyed()
        && !isFinishing()
        && !rendererRecovering;
  }

  private void runtimeConnectFailed(WebView candidate, RuntimeClient client, long attempt) {
    if (!currentRuntimeAttempt(candidate, client, attempt)) return;
    runtimeConnecting = false;
    runtimeReady = false;
    if (!BuildConfig.RUNTIME_PILOT) {
      showStartupError();
      return;
    }
    runtimeLost = true;
    runtime.release();
    long now = android.os.SystemClock.elapsedRealtime();
    if (BuildConfig.RUNTIME_RETIRE
        && resumed
        && !nativeHome
        && (lastRuntimeReconnect == 0 || now - lastRuntimeReconnect >= 30000)) {
      lastRuntimeReconnect = now;
      ui.postDelayed(
          () -> {
            if (web == candidate
                && runtimeLost
                && !runtimeConnecting
                && !isDestroyed()
                && !nativeHome) connectWebRuntime();
          },
          300);
    } else offerRuntimeRetry();
  }

  private void connectWebRuntime() {
    if (web == null || runtimeConnecting || isDestroyed() || isFinishing() || rendererRecovering)
      return;
    clearRuntimeRetry();
    runtimeConnecting = true;
    final WebView candidate = web;
    final long attempt = ++runtimeAttempt;
    // Capture the initial state on the UI thread, not when startup happens
    // to run. Lifecycle changes can now supersede it even across Binder threads.
    final RuntimeClient startupClient = BuildConfig.RUNTIME_PILOT ? runtime.lease() : null;
    final boolean startupActive = resumed,
        startupRecording = startupActive && "/planner/edit/".equals(currentPath);
    final long startupSequence = BuildConfig.RUNTIME_PILOT ? RuntimeClient.nextStateSequence() : 0;
    Runnable connect =
        () -> {
          try {
            String token =
                startupClient == null
                    ? RuntimeLeaseController.startEmbedded(getApplicationContext())
                    : startupClient.startAt(startupSequence, startupActive, startupRecording);
            ui.post(
                () -> {
                  if (!currentRuntimeAttempt(candidate, startupClient, attempt)) return;
                  CookieManager.getInstance()
                      .setCookie(
                          ORIGIN,
                          "pea_session=" + token + "; Path=/; HttpOnly; SameSite=Strict",
                          ok -> {
                            if (!currentRuntimeAttempt(candidate, startupClient, attempt)) return;
                            if (!ok || (BuildConfig.VERIFICATION && verificationRejectCookie)) {
                              runtimeConnectFailed(candidate, startupClient, attempt);
                              return;
                            }
                            runtimeConnecting = false;
                            runtimeReady = true;
                            runtimeLost = false;
                            clearRuntimeRetry();
                            if (candidate.getUrl() == null || pendingPath != null) openInitial();
                            // A live page is not reloaded and its outstanding writes
                            // are never automatically replayed by the native layer.
                            else if (nativeHome) scheduleHomeReclaim();
                          });
                });
          } catch (Throwable failure) {
            android.util.Log.e(
                "mnml",
                "Embedded runtime failed to start (" + failure.getClass().getSimpleName() + ")");
            ui.post(() -> runtimeConnectFailed(candidate, startupClient, attempt));
          }
        };
    runtime.connect(connect);
  }

  private static boolean trusted(Uri uri) {
    return uri != null
        && "http".equals(uri.getScheme())
        && "127.0.0.1".equals(uri.getHost())
        && uri.getPort() == BuildConfig.RUNTIME_PORT
        && uri.getUserInfo() == null;
  }

  private static boolean page(Uri uri) {
    if (!trusted(uri)) return false;
    String p = uri.getPath();
    return RouteTable.contains(p);
  }

  private boolean onPage(String p) {
    if (web == null || web.getUrl() == null) return false;
    Uri uri = Uri.parse(web.getUrl());
    return trusted(uri) && p.equals(uri.getPath());
  }

  private static WebResourceResponse blocked(int status, String text) {
    return new WebResourceResponse(
        "text/plain",
        "UTF-8",
        status,
        text,
        Collections.singletonMap("Cache-Control", "no-store"),
        new ByteArrayInputStream(new byte[0]));
  }

  private void openNotificationSettings() {
    try {
      startActivity(
          new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
              .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName()));
    } catch (RuntimeException ignored) {
    }
  }

  private boolean rssReaderPage() {
    return ("/rss/".equals(currentPath) || "/rss/category/".equals(currentPath))
        && (onPage("/rss/") || onPage("/rss/category/"));
  }

  private boolean notesReminderPage() {
    return onPage("/planner/reminders/") || onPage("/planner/edit/");
  }

  private void refreshReminderSchedule() {
    new Thread(
            () -> {
              try {
                if (BuildConfig.RUNTIME_PILOT) {
                  try (RuntimeClient temporary = new RuntimeClient(getApplicationContext())) {
                    temporary.reminders();
                  }
                } else
                  EmbeddedRuntime.prepare(getApplicationContext()).callAttr("deliver_reminders");
              } catch (Throwable e) {
                AppDiagnostics.warn("Reminder reschedule failed", e);
              }
            },
            "pea-reminders")
        .start();
  }

  private boolean sensorCatalogPath() {
    return "/tools/".equals(currentPath);
  }

  private boolean sensorCatalogPage() {
    return sensorCatalogPath() && onPage("/tools/");
  }

  private boolean capturePage() {
    return onPage("/codes/")
        || onPage("/media/")
        || onPage("/planner/edit/")
        || (meshPrivacy && onPage("/tools/") && meshRadio != null && meshRadio.foreground());
  }

  private boolean validPage() {
    return web != null && web.getUrl() != null && page(Uri.parse(web.getUrl()));
  }

  private void openInitial() {
    if (web == null) return;
    runtimeReady = true;
    String path = pendingPath;
    pendingPath = null;
    web.loadUrl(ORIGIN + (path == null ? "/" : path));
  }

  // The WebView is restricted to authenticated loopback routes and packaged
  // resources, with a CSP and origin checks on native bridge operations.
  @android.annotation.SuppressLint("SetJavaScriptEnabled")
  private static void enableLocalJavaScript(WebSettings settings) {
    settings.setJavaScriptEnabled(true);
  }

  /** Show recovery controls in the app language while preserving local data. */
  private void showStartupError() {
    if (isDestroyed() || rendererRecovering || web == null) return;
    releasePlannerEntryCover();
    clearRuntimeRetry();
    applyNativePalette();
    android.widget.ScrollView panel = new android.widget.ScrollView(this);
    panel.setFillViewport(true);
    panel.setBackgroundColor(dialogBackground);
    android.widget.LinearLayout content = new android.widget.LinearLayout(this);
    content.setOrientation(android.widget.LinearLayout.VERTICAL);
    int inset = Math.round(24 * getResources().getDisplayMetrics().density);
    content.setPadding(inset, inset, inset, inset);
    android.widget.TextView message = new android.widget.TextView(this);
    android.content.res.Configuration language =
        new android.content.res.Configuration(getResources().getConfiguration());
    language.setLocale("it".equals(currentLanguage) ? java.util.Locale.ITALIAN : java.util.Locale.ENGLISH);
    message.setText(createConfigurationContext(language).getString(R.string.runtime_start_error));
    message.setTextColor(dialogForeground);
    message.setTextSize(18);
    content.addView(message, new android.widget.LinearLayout.LayoutParams(-1, -2));
    android.widget.Button retry = new android.widget.Button(this);
    retry.setText(local("Retry", "Riprova"));
    retry.setTextColor(dialogAccent);
    retry.setOnClickListener(v -> connectWebRuntime());
    content.addView(retry, new android.widget.LinearLayout.LayoutParams(-1, -2));
    android.widget.Button home = new android.widget.Button(this);
    home.setText(local("Home", "Home"));
    home.setTextColor(dialogForeground);
    home.setOnClickListener(v -> leaveFailedStartup());
    content.addView(home, new android.widget.LinearLayout.LayoutParams(-1, -2));
    panel.addView(content, new android.widget.ScrollView.LayoutParams(-1, -2));
    startupRecovery = panel;
    shellRoot.addView(panel, new FrameLayout.LayoutParams(-1, -1));
    retry.requestFocus();
  }

  private void leaveFailedStartup() {
    if (startupRecovery == null || runtimeConnecting) return;
    clearRuntimeRetry();
    runtimeAttempt++;
    runtimeReady = false;
    runtimeLost = false;
    pendingPath = null;
    notesCapture.clear();
    setIntent(new Intent(Intent.ACTION_MAIN));
    WebView failed = web;
    web = null;
    webGeneration++;
    launcherPageReady = false;
    if (failed != null) {
      failed.removeJavascriptInterface("PeaNative");
      shellRoot.removeView(failed);
      failed.destroy();
    }
    showNativeHome();
  }

  private void rememberAcceptedIntent(Intent accepted) {
    Intent copy = new Intent(accepted);
    // Share content is owned by CaptureAdmission, never a saved-state
    // Bundle or an Activity Intent retained after admission.
    if (Intent.ACTION_SEND.equals(copy.getAction())) copy.removeExtra(Intent.EXTRA_TEXT);
    setIntent(copy);
  }

  private void forgetCaptureIntent() {
    Intent intent = getIntent();
    if (intent != null
        && (Intent.ACTION_SEND.equals(intent.getAction())
            || NOTES_CAPTURE.equals(intent.getAction()))) setIntent(new Intent(Intent.ACTION_MAIN));
  }

  private String intentPath(Intent i) {
    if (i != null && NOTES_CAPTURE.equals(i.getAction())) {
      if (!notesCapture.offer("")) {
        Toast.makeText(this, R.string.capture_pending, Toast.LENGTH_LONG).show();
        return null;
      }
      try {
        android.content.pm.ShortcutManager manager =
            getSystemService(android.content.pm.ShortcutManager.class);
        if (manager != null) manager.reportShortcutUsed("quick-note");
      } catch (RuntimeException ignored) {
      }
      return "/planner/edit/?capture=1";
    }
    if (i != null && Intent.ACTION_SEND.equals(i.getAction()) && "text/plain".equals(i.getType())) {
      CharSequence shared = i.getCharSequenceExtra(Intent.EXTRA_TEXT);
      if (shared != null && shared.length() > 0 && shared.length() <= 512 * 1024) {
        if (!notesCapture.offer(shared.toString())) {
          Toast.makeText(this, R.string.capture_pending, Toast.LENGTH_LONG).show();
          return null;
        }
        return "/planner/edit/?capture=1";
      }
      if (shared != null && shared.length() > 512 * 1024)
        Toast.makeText(this, R.string.capture_too_large, Toast.LENGTH_LONG).show();
    }
    return IntentRoutes.fromUri(i == null ? null : i.getData());
  }

  @Override
  protected void onNewIntent(Intent i) {
    super.onNewIntent(i);
    if (notesCapture.pending()) {
      Toast.makeText(this, R.string.capture_pending, Toast.LENGTH_LONG).show();
      return;
    }
    String path = intentPath(i);
    if (path == null) return;
    rememberAcceptedIntent(i);
    if (path.equals("/planner/edit/?capture=1") && onPage("/planner/edit/")) {
      WebView owner = web;
      long generation = webGeneration, ticket = notesCapture.ticket();
      owner.evaluateJavascript(
          "window.peaNotesOpenCapture ? window.peaNotesOpenCapture(" + ticket + ") : false",
          result -> {
            if (owner == web
                && generation == webGeneration
                && !rendererRecovering
                && notesCapture.pending()
                && notesCapture.ticket() == ticket
                && !"true".equals(result)) openRoute(path);
          });
    } else openRoute(path);
  }

  private void refreshRssAlerts() {
    new Thread(
            () -> {
              try {
                if (BuildConfig.RUNTIME_PILOT) {
                  try (RuntimeClient temporary = new RuntimeClient(getApplicationContext())) {
                    temporary.alerts();
                  }
                } else
                  EmbeddedRuntime.prepare(getApplicationContext()).callAttr("deliver_rss_alerts");
              } catch (Throwable e) {
                AppDiagnostics.warn("RSS alerts unavailable", e);
              }
            },
            "pea-rss-alerts")
        .start();
  }

  @Override
  public boolean dispatchTouchEvent(android.view.MotionEvent event) {
    if (resumed && monitorSensors != null && sensorCatalogPath()) monitorSensors.touch(event);
    return super.dispatchTouchEvent(event);
  }

  @Override
  public boolean dispatchKeyEvent(android.view.KeyEvent event) {
    if (resumed && monitorSensors != null && sensorCatalogPath()) monitorSensors.key(event);
    return super.dispatchKeyEvent(event);
  }

  @Override
  public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
    super.onRequestPermissionsResult(code, perms, results);
    if (code == 42) {
      if (sensorCatalogPage())
        web.evaluateJavascript("window.peaMonitorForeground&&window.peaMonitorForeground()", null);
      return;
    }
    if (code == NativeCapture.PERMISSION) {
      if (capture != null)
        capture.permission(
            results.length > 0
                && results[0] == PackageManager.PERMISSION_GRANTED
                && onPage("/media/"));
      return;
    }
    if (code == MESH_CAPTURE_PERMISSION && meshHandoff) {
      meshCaptureGranted = results.length > 0;
      for (int result : results) meshCaptureGranted &= result == PackageManager.PERMISSION_GRANTED;
      meshHandoffResult = true;
      finishMeshHandoff();
      return;
    }
    if (code == 28 || code == 29) {
      if (onPage("/tools/"))
        web.evaluateJavascript("window.peaMorsePermission&&window.peaMorsePermission()", null);
      return;
    }
    if (code == 25) {
      if (onPage("/tools/"))
        web.evaluateJavascript(
            "window.peaMeshNotificationPermission&&window.peaMeshNotificationPermission()", null);
      return;
    }
    if (code == 24) {
      if (onPage("/tools/"))
        web.evaluateJavascript("window.peaMeshPermission&&window.peaMeshPermission()", null);
      return;
    }
    if (code == 23) {
      if (onPage("/tools/"))
        web.evaluateJavascript(
            "window.peaMeasurementPermission&&window.peaMeasurementPermission()", null);
      return;
    }
    if (code == 22) {
      if (onPage("/tools/"))
        web.evaluateJavascript(
            "window.peaMeasurementPermission&&window.peaMeasurementPermission()", null);
      return;
    }
    if (code == 21) {
      if (onPage("/points/") || onPage("/planner/edit/"))
        web.evaluateJavascript("window.peaPointPermission&&window.peaPointPermission()", null);
      return;
    }
    if (code == 19 || code == 20) {
      if (onPage("/tools/"))
        web.evaluateJavascript(
            "window.peaMonitorToolPermission&&window.peaMonitorToolPermission()", null);
      return;
    }
    if (code == 18) {
      if (sensorCatalogPage())
        web.evaluateJavascript(
            "window.peaMonitorForeground&&window.peaMonitorForeground();window.peaMonitorToolPermission&&window.peaMonitorToolPermission()",
            null);
      return;
    }
    if (code == 15) {
      if (onPage("/rss/settings/"))
        web.evaluateJavascript(
            "window.peaRssNotificationPermission&&window.peaRssNotificationPermission()", null);
      refreshRssAlerts();
    }
    if (code == 14 && notesReminderPage()) {
      web.evaluateJavascript(
          "window.peaNotificationPermission&&window.peaNotificationPermission("
              + AndroidSystem.notificationsAllowed()
              + ")",
          null);
      refreshReminderSchedule();
    }
    if (code == MediaAccessController.CAMERA) mediaAccess.permissionResult(results);
  }

  @Override
  protected void onActivityResult(int request, int result, Intent data) {
    super.onActivityResult(request, result, data);
    if (request == MESH_ENABLE_BLUETOOTH) {
      if (onPage("/tools/") && web != null)
        web.evaluateJavascript(
            "window.peaMeshBluetoothResult&&window.peaMeshBluetoothResult()", null);
      return;
    }
    if (request == NativeCapture.REQUEST) {
      if (capture != null) capture.result(result, data);
      return;
    }
    Uri uri = result == RESULT_OK && data != null ? data.getData() : null;
    if (uri != null && !"content".equals(uri.getScheme())) uri = null;
    if (request == MESH_PICK && meshHandoff) {
      meshPicked = uri;
      meshHandoffResult = true;
      finishMeshHandoff();
      return;
    }
    if (request == MediaAccessController.PICK_IMAGE) {
      mediaAccess.pickerResult(uri);
    } else if (request == NativeExport.REQUEST) {
      if (export != null) export.complete(uri);
    }
  }

  private boolean tetrisPath() {
    return "/games/tetris/".equals(currentPath) || "/games/projections/".equals(currentPath);
  }

  private boolean tetrisPage() {
    return tetrisPath() && (onPage("/games/tetris/") || onPage("/games/projections/"));
  }

  /** All foreground-only acquisition ends at a document or lifecycle boundary. */
  private void stopForegroundAcquisition() {
    speech.stop();
    mediaAccess.disarm();
    stopRssStream();
    stopMorse();
    if (tetrisTilt != null) tetrisTilt.stop();
    if (diceShake != null) diceShake.stop();
    if (monitorSensors != null) monitorSensors.stop();
    if (monitorInstruments != null) monitorInstruments.stop();
    if (measurementCamera != null) measurementCamera.stop();
    stopHeart();
  }

  private boolean heartAwake;

  private void stopHeart() {
    if (heartCapture != null) heartCapture.stop();
    if (heartAwake) {
      heartAwake = false;
      if (notesAwake == 0)
        getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    }
  }

  private void clearNotesAwake() {
    notesAwake = 0;
    getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
  }

  private LaptopAccess laptopAccess;

  void exportLaptopCertificate(byte[] bytes) {
    if (export == null || !validExportPage() || !resumed) return;
    String id =
        export.begin(
            "mnml-laptop-ca.cer", "application/x-x509-ca-cert", bytes.length, webGeneration);
    if (!id.isEmpty()
        && export.append(
            id, android.util.Base64.encodeToString(bytes, android.util.Base64.NO_WRAP)))
      export.finish(id);
  }

  private final class Bridge {
    private final WebView owner;
    private final MotionBridge motion;

    Bridge(WebView owner) {
      this.owner = owner;
      motion =
          new MotionBridge(
              owner,
              new MotionBridge.Host() {
                public boolean admitted() {
                  return Bridge.this.admitted();
                }

                public void dispatch(Runnable operation) {
                  Bridge.this.dispatch(operation);
                }

                public boolean resumed() {
                  return MainActivity.this.resumed;
                }

                public String path() {
                  return currentPath;
                }

                public WebView web() {
                  return MainActivity.this.web;
                }

                public boolean onPage(String path) {
                  return MainActivity.this.onPage(path);
                }

                public boolean rssReaderPage() {
                  return MainActivity.this.rssReaderPage();
                }

                public boolean tetrisPath() {
                  return MainActivity.this.tetrisPath();
                }

                public boolean tetrisPage() {
                  return MainActivity.this.tetrisPage();
                }

                public DiceShake shake() {
                  return diceShake;
                }

                public TetrisTilt tilt() {
                  return tetrisTilt;
                }

                public int displayRotation() {
                  return getWindowManager().getDefaultDisplay().getRotation();
                }
              });
    }

    private boolean admitted() {
      return owner == web && !rendererRecovering && !currentPath.isEmpty();
    }

    private void dispatch(Runnable operation) {
      final long generation = webGeneration, lifecycle = bridgeLifecycle;
      if (!admitted()) return;
      MainActivity.this.runOnUiThread(
          () -> {
            if (admitted()
                && webGeneration == generation
                && bridgeLifecycle == lifecycle
                && !rendererRecovering) operation.run();
          });
    }

    @JavascriptInterface
    public void plannerListReady(String url) {
      dispatch(
          () -> {
            if (plannerEntryCover && onPage("/planner/") && owner.getUrl().equals(url))
              revealPlannerEntry(owner, webGeneration);
          });
    }

    /** Restrict local speech to the visible Notes editor or RSS article in this bridge generation. */
    @JavascriptInterface
    public void readAloud(String action, int token, String text, int voice, double speed) {
      if (action == null || action.length() > 8 || text == null || text.length() > 500000) return;
      dispatch(/** Recheck access after switching from the Javascript thread. */ () -> {
        if (!resumed || nativeHome) return;
        boolean note = onPage("/planner/edit/") && !fingerprint.suspended();
        boolean article = onPage("/rss/article/");
        if (!note && !article) return;
        if (article && "play".equals(action)) stopRssStream();
        speech.command(owner, action, token, text, voice, (float) speed);
      });
    }

    /** Offer an explicit, constrained handoff from the editor. Only the system dialer places calls. */
    @JavascriptInterface
    public void noteDestination(String value) {
      if (value == null || value.length() > 8192) return;
      dispatch(/** Recheck the visible document before showing the actual destination. */ () -> {
        if (!resumed || !onPage("/planner/edit/") || fingerprint.suspended()) return;
        Intent intent;
        String display = value;
        try {
          if (value.startsWith("calendar:")) {
            JSONObject data = new JSONObject(value.substring(9));
            long start = data.getLong("start"), end = data.getLong("end");
            if (start >= end) return;
            display = data.getString("label") + "\n" + new java.util.Date(start) + "\n" + data.getString("place");
            intent = new Intent(Intent.ACTION_INSERT, android.provider.CalendarContract.Events.CONTENT_URI)
                .putExtra(android.provider.CalendarContract.Events.TITLE, data.getString("label"))
                .putExtra(android.provider.CalendarContract.Events.EVENT_LOCATION, data.getString("place"))
                .putExtra(android.provider.CalendarContract.EXTRA_EVENT_BEGIN_TIME, start)
                .putExtra(android.provider.CalendarContract.EXTRA_EVENT_END_TIME, end);
          } else if (value.startsWith("share:")) {
            display = value.substring(6);
            intent = Intent.createChooser(new Intent(Intent.ACTION_SEND).setType("text/plain")
                .putExtra(Intent.EXTRA_TEXT, display), null);
          } else {
            Uri uri = Uri.parse(value);
            if (Uri.decode(value).matches("(?s).*\\p{Cntrl}.*")) return;
            if (value.matches("tel:\\+?[0-9]{3,15}")) intent = new Intent(Intent.ACTION_DIAL, uri);
            else if (value.matches("sms:\\+?[0-9]{3,15}|mailto:[A-Za-z0-9_.+\\-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,63}"))
              intent = new Intent(Intent.ACTION_SENDTO, uri);
            else if (value.matches("geo:-?[0-9.]+,-?[0-9.]+(\\?q=[^#]{1,512})?")
                || (("https".equals(uri.getScheme()) || "http".equals(uri.getScheme()))
                    && uri.getHost() != null && uri.getUserInfo() == null && !trusted(uri)
                    && !value.contains("\\"))) intent = new Intent(Intent.ACTION_VIEW, uri);
            else return;
          }
        } catch (Exception invalid) { return; }
        final long generation = webGeneration;
        showThemed(dialogBuilder().setMessage(display)
            .setNegativeButton(local("Cancel","Annulla"),null)
            .setPositiveButton(local("Open","Apri"), /** Reject stale handoffs after navigation. */ (dialog,which) -> {
              if (generation != webGeneration || !resumed || fingerprint.suspended() || !onPage("/planner/edit/")) return;
              try { startActivity(intent); }
              catch (RuntimeException unavailable) {
                Toast.makeText(MainActivity.this, local("App unavailable","App non disponibile"), Toast.LENGTH_SHORT).show();
              }
            }).create());
      });
    }

    /** Advertise only the production native gate on authenticated Planner pages. */
    @JavascriptInterface
    public boolean plannerFingerprintAvailable() {
      return !BuildConfig.RUNTIME_PILOT && admitted() && currentPath.startsWith("/planner/");
    }

    /** Let Planner suppress offline snapshots for the entire unlocked document lifetime. */
    @JavascriptInterface
    public boolean plannerUnlocked() {
      return plannerFingerprintAvailable() && !"[]".equals(AndroidSystem.plannerAccess);
    }

    /** Request a scoped native prompt. Neither success nor a grant is accepted from web content. */
    @JavascriptInterface
    public void plannerFingerprint(String operation, String kind, String id) {
      dispatch(() -> {
        if (resumed && !nativeHome && !fingerprint.suspended() && onPage(currentPath)
            && ("note".equals(kind) ? onPage("/planner/edit/") :
                (onPage("/planner/") || onPage("/planner/search/") || onPage("/planner/folders/")
                || onPage("/planner/tasks/") || onPage("/planner/projects/"))))
          fingerprint.request(owner, operation, kind, id);
      });
    }

    @JavascriptInterface
    public void laptopOpen() {
      dispatch(
          () -> {
            if (resumed && onPage("/planner/settings/")) {
              if (laptopAccess == null) laptopAccess = new LaptopAccess(MainActivity.this);
              laptopAccess.show();
            }
          });
    }

    @JavascriptInterface
    public void notesBodySelection(boolean selected) {
      dispatch(
          () -> {
            if (owner == web && resumed && onPage("/planner/edit/"))
              notesSelection.update(selected);
          });
    }

    @JavascriptInterface
    public void notesSelectionClipboard(String command) {
      if (!"copy".equals(command) && !"cut".equals(command) && !"paste".equals(command)) return;
      dispatch(
          () -> {
            if (owner != web || !resumed || !onPage("/planner/edit/")) return;
            if (!notesSelection.clipboard(command))
              owner.evaluateJavascript(
                  "window.peaNotesClipboardFallback?.(" + org.json.JSONObject.quote(command) + ")",
                  null);
          });
    }

    @JavascriptInterface
    public void notesKeyboard(boolean show) {
      dispatch(
          () -> {
            if (owner != web || !resumed || !onPage("/planner/edit/")) return;
            android.view.inputmethod.InputMethodManager ime =
                getSystemService(android.view.inputmethod.InputMethodManager.class);
            if (ime == null) return;
            if (show) {
              owner.requestFocus();
              ime.showSoftInput(owner, android.view.inputmethod.InputMethodManager.SHOW_IMPLICIT);
            } else ime.hideSoftInputFromWindow(owner.getWindowToken(), 0);
          });
    }

    @JavascriptInterface
    public void notesHaptic() {
      dispatch(
          () -> {
            if (owner == web && resumed && onPage("/planner/edit/"))
              owner.performHapticFeedback(android.view.HapticFeedbackConstants.CLOCK_TICK);
          });
    }

    @JavascriptInterface
    public String notesCaptureText() {
      // Atomically transfer ownership to the volatile editor. Even if
      // its subsequent rendering fails, recreation cannot replay it.
      return admitted() && "/planner/edit/".equals(currentPath) ? notesCapture.take() : "";
    }

    @JavascriptInterface
    public void notesCaptureConsumed() {
      dispatch(
          () -> {
            if (onPage("/planner/edit/") && !notesCapture.pending()) forgetCaptureIntent();
          });
    }

    @JavascriptInterface
    public void notesCaptureCancelled(long ticket) {
      if (!admitted() || !"/planner/edit/".equals(currentPath)) return;
      notesCapture.cancel(ticket);
      dispatch(
          () -> {
            if (!notesCapture.pending()) forgetCaptureIntent();
          });
    }

    /** Route an explicit video request after silencing the article player. */
    @JavascriptInterface
    public void rssPlayYoutube(long id, String videoId) {
      dispatch(/** Prevent overlapping article narration and video sound. */ () -> {
        if (onPage("/rss/article/")) speech.stop();
        rssPlayback.youtube(id, videoId);
      });
    }

    /** Hand a stream to native playback without overlapping article narration. */
    @JavascriptInterface
    public void rssPlayStream(long id, String key, String license, int token) {
      dispatch(/** Stop article speech when switching to native streaming. */ () -> {
        if (onPage("/rss/article/")) speech.stop();
        rssPlayback.stream(id, key, license, token);
      });
    }

    @JavascriptInterface
    public void setNotesAwake(String kind, boolean enabled) {
      dispatch(
          () -> {
            int bit = "recording".equals(kind) ? 1 : "transcription".equals(kind) ? 2 : 0;
            if (bit == 0 || !"/planner/edit/".equals(currentPath)) return;
            if (enabled && resumed && onPage("/planner/edit/")) notesAwake |= bit;
            else notesAwake &= ~bit;
            if (notesAwake != 0)
              getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else clearNotesAwake();
          });
    }

    private final SensorBridge sensors =
        new SensorBridge(
            MainActivity.this,
            new SensorBridge.Host() {
              public boolean admitted() {
                return Bridge.this.admitted();
              }

              public void dispatch(Runnable task) {
                Bridge.this.dispatch(task);
              }

              public boolean sensorCatalogPath() {
                return MainActivity.this.sensorCatalogPath();
              }

              public boolean sensorCatalogPage() {
                return MainActivity.this.sensorCatalogPage();
              }

              public boolean onPage(String path) {
                return MainActivity.this.onPage(path);
              }

              public boolean resumed() {
                return MainActivity.this.resumed;
              }

              public String path() {
                return currentPath;
              }

              public void stopHeart() {
                MainActivity.this.stopHeart();
              }

              public MonitorSensors sensors() {
                return monitorSensors;
              }

              public MonitorInstruments instruments() {
                return monitorInstruments;
              }

              public MeasurementCamera camera() {
                return measurementCamera;
              }

              public WebView web() {
                return MainActivity.this.web;
              }
            });

    @JavascriptInterface
    public String sensorResearchProfile() {
      return sensors.sensorResearchProfile();
    }

    @JavascriptInterface
    public void setMonitorSensors(boolean enabled, int token) {
      sensors.setMonitorSensors(enabled, token);
    }

    @JavascriptInterface
    public void selectMonitorSensor(int id, boolean enabled) {
      sensors.selectMonitorSensor(id, enabled);
    }

    @JavascriptInterface
    public void measureSensorOnce(int id) {
      sensors.measureSensorOnce(id);
    }

    @JavascriptInterface
    public void testSensorOutput(int id) {
      sensors.testSensorOutput(id);
    }

    @JavascriptInterface
    public void requestSensorStreamPermission(int id) {
      sensors.requestSensorStreamPermission(id);
    }

    @JavascriptInterface
    public boolean monitorToolAllowed(String tool) {
      return sensors.monitorToolAllowed(tool);
    }

    @JavascriptInterface
    public void requestMonitorToolPermission(String tool) {
      sensors.requestMonitorToolPermission(tool);
    }

    @JavascriptInterface
    public void setMonitorTool(String tool, int token) {
      sensors.setMonitorTool(tool, token);
    }

    @JavascriptInterface
    public void setHeartSession(int duration, int token) {
      dispatch(
          () -> {
            if (!"/tools/".equals(currentPath)) return;
            stopHeart();
            if (!resumed
                || !onPage("/tools/")
                || (duration != 30 && duration != 60 && duration != 120)) return;
            monitorSensors.stop();
            monitorInstruments.stop();
            measurementCamera.stop();
            heartAwake = true;
            getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            heartCapture.start(
                duration,
                data -> {
                  if (!resumed || !onPage("/tools/")) {
                    stopHeart();
                    if (meshRadio != null) meshRadio.stop();
                    return;
                  }
                  if (data.optBoolean("done")) {
                    heartAwake = false;
                    if (notesAwake == 0)
                      getWindow()
                          .clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                  }
                  web.evaluateJavascript(
                      "window.peaHeartUpdate&&window.peaHeartUpdate(" + token + "," + data + ")",
                      null);
                });
          });
    }

    @JavascriptInterface
    public boolean morseAvailable(boolean receive, boolean sound) {
      return admitted()
          && "/tools/".equals(currentPath)
          && (sound
              ? morseAudio != null && morseAudio.available(receive)
              : morse != null && morse.available(!receive));
    }

    @JavascriptInterface
    public boolean morseAllowed(boolean receive, boolean sound) {
      return admitted()
          && "/tools/".equals(currentPath)
          && (sound
              ? (!receive
                  || checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                      == PackageManager.PERMISSION_GRANTED)
              : checkSelfPermission(Manifest.permission.CAMERA)
                  == PackageManager.PERMISSION_GRANTED);
    }

    @JavascriptInterface
    public void morsePermission(boolean receive, boolean sound) {
      dispatch(
          () -> {
            if (resumed && onPage("/tools/") && !morseAllowed(receive, sound))
              requestPermissions(
                  new String[] {
                    sound ? Manifest.permission.RECORD_AUDIO : Manifest.permission.CAMERA
                  },
                  sound ? 29 : 28);
          });
    }

    @JavascriptInterface
    public void morseStop() {
      dispatch(
          () -> {
            if (onPage("/tools/")) stopMorse();
          });
    }

    @JavascriptInterface
    public void morseStart(int token, boolean receive, String text, boolean sound, int hz) {
      dispatch(
          () -> {
            if (!resumed || !onPage("/tools/") || !morseAllowed(receive, sound)) return;
            stopMorse();
            monitorSensors.stop();
            monitorInstruments.stop();
            measurementCamera.stop();
            stopHeart();
            morseAwake = true;
            getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            MorseLight.Callback cb =
                data -> {
                  if (!resumed || !onPage("/tools/")) {
                    stopMorse();
                    return;
                  }
                  web.evaluateJavascript(
                      "window.peaMorseUpdate&&window.peaMorseUpdate(" + token + "," + data + ")",
                      null);
                  if (data.optBoolean("done")) stopMorse();
                };
            if (sound)
              morseAudio.start(text, receive, MorseTone.validHz(hz) ? hz : MorseTone.HZ, cb);
            else morse.start(text, receive, cb);
          });
    }

    @JavascriptInterface
    public boolean meshAllowed() {
      return admitted()
          && "/tools/".equals(currentPath)
          && meshRadio != null
          && meshRadio.allowed();
    }

    @JavascriptInterface
    public String meshBluetoothState() {
      return owner == web && "/tools/".equals(currentPath) && meshRadio != null
          ? meshRadio.bluetoothState()
          : "unavailable";
    }

    @JavascriptInterface
    public void requestMeshBluetooth() {
      dispatch(
          () -> {
            if (owner != web || !resumed || !onPage("/tools/") || meshRadio == null) return;
            if ("off".equals(meshRadio.bluetoothState())
                && (android.os.Build.VERSION.SDK_INT < 31
                    || checkSelfPermission(Manifest.permission.BLUETOOTH_CONNECT)
                        == PackageManager.PERMISSION_GRANTED)) {
              try {
                startActivityForResult(
                    new Intent(android.bluetooth.BluetoothAdapter.ACTION_REQUEST_ENABLE),
                    MESH_ENABLE_BLUETOOTH);
                return;
              } catch (SecurityException denied) {
              } catch (RuntimeException ignored) {
              }
            }
            web.evaluateJavascript(
                "window.peaMeshBluetoothResult&&window.peaMeshBluetoothResult()", null);
          });
    }

    @JavascriptInterface
    public void requestMeshPermission() {
      dispatch(
          () -> {
            if (resumed && onPage("/tools/") && meshRadio != null && !meshRadio.allowed())
              requestPermissions(meshRadio.permissions(), 24);
          });
    }

    @JavascriptInterface
    public boolean meshNotificationsAllowed() {
      return MainActivity.this.meshNotificationsAllowed();
    }

    @JavascriptInterface
    public void requestMeshNotifications() {
      dispatch(
          () -> {
            if (!resumed || !onPage("/tools/") || MainActivity.this.meshNotificationsAllowed())
              return;
            if (android.os.Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED)
              requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 25);
            else
              try {
                startActivity(
                    new Intent(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS)
                        .putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName()));
              } catch (RuntimeException ignored) {
              }
          });
    }

    @JavascriptInterface
    public void meshVisibleRoom(String room) {
      dispatch(
          () -> {
            if (onPage("/tools/"))
              meshVisibleRoom = room != null && room.matches("dm:[a-f0-9]{40}") ? room : "";
          });
    }

    @JavascriptInterface
    public void meshClearNotification() {
      dispatch(
          () -> {
            if (onPage("/tools/")) clearMeshNotification();
          });
    }

    @JavascriptInterface
    public void meshPrivacy(boolean enabled) {
      dispatch(
          () -> {
            if (onPage("/tools/")) setMeshPrivacy(enabled);
          });
    }

    @JavascriptInterface
    public void meshPrepare(int token) {
      dispatch(
          () -> {
            if (!resumed || !onPage("/tools/") || meshRadio == null) return;
            monitorSensors.stop();
            monitorInstruments.stop();
            measurementCamera.stop();
            stopHeart();
            nfc.stop(false);
            setMeshPrivacy(true);
            meshRadio.prepare(
                data -> {
                  if (!resumed || !onPage("/tools/")) {
                    if (!meshHandoffValid()) {
                      meshRadio.stop();
                      nfc.stop(false);
                    }
                    return;
                  }
                  if (data.optBoolean("done")) {
                    nfc.stop(false);
                    clearMeshNotification();
                    meshVisibleRoom = "";
                  }
                  String room = data.optString("room");
                  if (data.has("id")
                      && !data.optBoolean("own")
                      && room.matches("dm:[a-f0-9]{40}")
                      && !room.equals(meshVisibleRoom)) notifyMeshDirect();
                  web.evaluateJavascript(
                      "window.peaMeshUpdate&&window.peaMeshUpdate(" + token + "," + data + ")",
                      null);
                });
          });
    }

    @JavascriptInterface
    public void meshTrustTap(String fingerprint, String room) {
      dispatch(
          () -> {
            if (resumed && onPage("/tools/") && meshRadio != null)
              meshRadio.trustTap(fingerprint, room);
          });
    }

    @JavascriptInterface
    public void meshCreateGroup(String selected) {
      dispatch(
          () -> {
            if (resumed && onPage("/tools/") && meshRadio != null) meshRadio.createGroup(selected);
          });
    }

    @JavascriptInterface
    public void meshAcceptInvitation(String id) {
      dispatch(
          () -> {
            if (resumed && onPage("/tools/") && meshRadio != null) meshRadio.acceptInvitation(id);
          });
    }

    @JavascriptInterface
    public void meshDeclineInvitation(String id) {
      dispatch(
          () -> {
            if (resumed && onPage("/tools/") && meshRadio != null) meshRadio.declineInvitation(id);
          });
    }

    @JavascriptInterface
    public void meshLeaveGroup(String id) {
      dispatch(
          () -> {
            if (resumed && onPage("/tools/") && meshRadio != null) meshRadio.leaveGroup(id);
          });
    }

    @JavascriptInterface
    public void meshRemoveContact(String fingerprint) {
      dispatch(
          () -> {
            if (resumed && onPage("/tools/") && meshRadio != null)
              meshRadio.removeContact(fingerprint);
          });
    }

    @JavascriptInterface
    public void meshStart() {
      dispatch(
          () -> {
            if (resumed && onPage("/tools/") && meshRadio != null) {
              nfc.stop(false);
              meshRadio.start();
            }
          });
    }

    @JavascriptInterface
    public void meshStop() {
      dispatch(
          () -> {
            if (onPage("/tools/") && meshRadio != null) {
              meshHandoff = false;
              meshHandoffEpoch++;
              meshPicked = null;
              meshRadio.stop();
              nfc.stop(false);
              clearMeshNotification();
              meshVisibleRoom = "";
            }
          });
    }

    @JavascriptInterface
    public void meshNfc(String mode, String type, String recipient, int token, int request) {
      dispatch(
          () -> {
            if (resumed && onPage("/tools/") && meshRadio != null)
              nfc.startMeshNfc(mode, type, recipient, token, request);
          });
    }

    @JavascriptInterface
    public void meshSend(
        String message, String recipient, String reply, String mime, String media) {
      dispatch(
          () -> {
            if (resumed && onPage("/tools/") && meshRadio != null)
              meshRadio.send(message, recipient, reply, mime, media);
          });
    }

    @JavascriptInterface
    public void meshDeleteForMe(String id, String room) {
      dispatch(
          () -> {
            if (resumed && onPage("/tools/") && meshRadio != null) meshRadio.deleteForMe(id, room);
          });
    }

    @JavascriptInterface
    public void meshPick(String kind, int token) {
      dispatch(
          () -> {
            if (!resumed
                || !onPage("/tools/")
                || !meshPrivacy
                || meshHandoff
                || !meshRadio.pickerAllowed()
                || !Arrays.asList("image", "audio", "video").contains(kind)) {
              web.evaluateJavascript(
                  "window.peaMeshAttachment&&window.peaMeshAttachment("
                      + token
                      + ",'','','Attachment unavailable')",
                  null);
              return;
            }
            beginMeshHandoff(token, "pick:" + kind);
            try {
              startActivityForResult(
                  new Intent(Intent.ACTION_GET_CONTENT)
                      .setType(kind + "/*")
                      .addCategory(Intent.CATEGORY_OPENABLE),
                  MESH_PICK);
            } catch (RuntimeException e) {
              meshHandoffResult = true;
              finishMeshHandoff();
            }
          });
    }

    @JavascriptInterface
    public void meshCapture(String kind, int token) {
      dispatch(
          () -> {
            if (!resumed
                || !onPage("/tools/")
                || !meshPrivacy
                || meshHandoff
                || !meshRadio.pickerAllowed()
                || !"voice".equals(kind)) {
              web.evaluateJavascript(
                  "window.peaMeshCaptureReady&&window.peaMeshCaptureReady("
                      + token
                      + ","
                      + JSONObject.quote(kind)
                      + ",false)",
                  null);
              return;
            }
            String[] perms = {Manifest.permission.RECORD_AUDIO};
            ArrayList<String> missing = new ArrayList<>();
            for (String p : perms)
              if (checkSelfPermission(p) != PackageManager.PERMISSION_GRANTED) missing.add(p);
            if (missing.isEmpty()) {
              web.evaluateJavascript(
                  "window.peaMeshCaptureReady&&window.peaMeshCaptureReady("
                      + token
                      + ","
                      + JSONObject.quote(kind)
                      + ",true)",
                  null);
              return;
            }
            beginMeshHandoff(token, kind);
            requestPermissions(missing.toArray(new String[0]), MESH_CAPTURE_PERMISSION);
          });
    }

    private final MeasurementBridge measurement =
        new MeasurementBridge(
            MainActivity.this,
            new MeasurementBridge.Host() {
              public boolean admitted() {
                return Bridge.this.admitted();
              }

              public void dispatch(Runnable task) {
                Bridge.this.dispatch(task);
              }

              public boolean onPage(String path) {
                return MainActivity.this.onPage(path);
              }

              public boolean resumed() {
                return MainActivity.this.resumed;
              }

              public String path() {
                return currentPath;
              }

              public void stopHeart() {
                MainActivity.this.stopHeart();
              }

              public void heartAwake(boolean awake) {
                MainActivity.this.heartAwake = awake;
                if (awake)
                  getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
                else if (notesAwake == 0 && !morseAwake)
                  getWindow()
                      .clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
              }

              public MonitorSensors sensors() {
                return monitorSensors;
              }

              public MonitorInstruments instruments() {
                return monitorInstruments;
              }

              public MeasurementCamera camera() {
                return measurementCamera;
              }

              public WebView web() {
                return MainActivity.this.web;
              }
            });

    @JavascriptInterface
    public boolean opticalAllowed() {
      return measurement.opticalAllowed();
    }

    @JavascriptInterface
    public void requestOpticalPermission() {
      measurement.requestOpticalPermission();
    }

    @JavascriptInterface
    public void setOpticalSession(String kind, int token) {
      measurement.setOpticalSession(kind, token);
    }

    @JavascriptInterface
    public boolean acousticAllowed() {
      return measurement.acousticAllowed();
    }

    @JavascriptInterface
    public void requestAcousticPermission() {
      measurement.requestAcousticPermission();
    }

    @JavascriptInterface
    public void setAcousticSession(String kind, int token) {
      measurement.setAcousticSession(kind, token);
    }

    @JavascriptInterface
    public void finishAcousticSession() {
      measurement.finishAcousticSession();
    }

    @JavascriptInterface
    public boolean pointsAllowed() {
      return admitted()
          && ("/points/".equals(currentPath) || "/planner/edit/".equals(currentPath))
          && monitorInstruments.allowed("gps");
    }

    @JavascriptInterface
    public void requestPointsPermission() {
      dispatch(
          () -> {
            if (resumed
                && (onPage("/points/") || onPage("/planner/edit/"))
                && !monitorInstruments.allowed("gps"))
              requestPermissions(
                  new String[] {
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
                  },
                  21);
          });
    }

    @JavascriptInterface
    public void setPointSession(String kind, int token, double latitude, double longitude) {
      dispatch(
          () -> {
            if (!("/points/".equals(currentPath) || "/planner/edit/".equals(currentPath))) return;
            monitorSensors.stop();
            monitorInstruments.stop();
            if (!resumed
                || !(onPage("/points/") || onPage("/planner/edit/"))
                || !("save".equals(kind) || "guide".equals(kind))) return;
            final boolean guide = "guide".equals(kind);
            if (!Double.isFinite(latitude)
                || !Double.isFinite(longitude)
                || Math.abs(latitude) > 90
                || Math.abs(longitude) > 180) return;
            android.location.Location target = new android.location.Location("point");
            target.setLatitude(latitude);
            target.setLongitude(longitude);
            monitorInstruments.startPoint(
                guide,
                data -> {
                  if (!resumed || !(onPage("/points/") || onPage("/planner/edit/"))) {
                    monitorSensors.stop();
                    monitorInstruments.stop();
                    return;
                  }
                  if (guide && "Fix".equals(data.optString("state"))) {
                    android.location.Location here = new android.location.Location("gps");
                    here.setLatitude(data.optDouble("latitude"));
                    here.setLongitude(data.optDouble("longitude"));
                    MonitorInstruments.put(data, "distance", here.distanceTo(target));
                    MonitorInstruments.put(data, "bearingTrue", here.bearingTo(target));
                    android.hardware.GeomagneticField field =
                        new android.hardware.GeomagneticField(
                            (float) here.getLatitude(),
                            (float) here.getLongitude(),
                            (float) data.optDouble("altitude", 0),
                            System.currentTimeMillis());
                    MonitorInstruments.put(data, "declination", field.getDeclination());
                  }
                  web.evaluateJavascript(
                      "window.peaPointFix&&window.peaPointFix(" + token + "," + data + ")", null);
                });
            if (monitorInstruments.allowed("gps")) {
              // Guidance uses heading and gravity; capture only needs
              // the measured screen-relative pose of the accuracy ring.
              int[] types =
                  guide
                      ? new int[] {
                        monitorSensors.firstAvailable(
                            android.hardware.Sensor.TYPE_ROTATION_VECTOR,
                            android.hardware.Sensor.TYPE_GEOMAGNETIC_ROTATION_VECTOR),
                        monitorSensors.firstAvailable(
                            android.hardware.Sensor.TYPE_GRAVITY,
                            android.hardware.Sensor.TYPE_ACCELEROMETER),
                        monitorSensors.firstAvailable(android.hardware.Sensor.TYPE_MAGNETIC_FIELD)
                      }
                      : new int[] {
                        monitorSensors.firstAvailable(
                            android.hardware.Sensor.TYPE_GRAVITY,
                            android.hardware.Sensor.TYPE_ACCELEROMETER)
                      };
              monitorSensors.start(
                  json -> {
                    if (!resumed || !(onPage("/points/") || onPage("/planner/edit/"))) {
                      monitorSensors.stop();
                      monitorInstruments.stop();
                      return;
                    }
                    web.evaluateJavascript(
                        "window.peaPointHeading&&window.peaPointHeading("
                            + token
                            + ","
                            + json
                            + ","
                            + getWindowManager().getDefaultDisplay().getRotation()
                            + ")",
                        null);
                  },
                  types,
                  false);
            }
          });
    }

    @JavascriptInterface
    public boolean monitorActivityAllowed() {
      return admitted()
          && sensorCatalogPath()
          && checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION)
              == PackageManager.PERMISSION_GRANTED;
    }

    @JavascriptInterface
    public void requestMonitorActivity() {
      dispatch(
          () -> {
            if (!resumed
                || !sensorCatalogPage()
                || checkSelfPermission(Manifest.permission.ACTIVITY_RECOGNITION)
                    == PackageManager.PERMISSION_GRANTED) return;
            boolean asked =
                getPreferences(MODE_PRIVATE).getBoolean("monitorActivityRequested", false);
            if (asked
                && !shouldShowRequestPermissionRationale(
                    Manifest.permission.ACTIVITY_RECOGNITION)) {
              try {
                startActivity(
                    new Intent(
                        android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + getPackageName())));
              } catch (RuntimeException ignored) {
              }
            } else {
              getPreferences(MODE_PRIVATE)
                  .edit()
                  .putBoolean("monitorActivityRequested", true)
                  .apply();
              requestPermissions(new String[] {Manifest.permission.ACTIVITY_RECOGNITION}, 18);
            }
          });
    }

    @JavascriptInterface
    public boolean diceShakeAvailable() {
      return motion.diceShakeAvailable();
    }

    @JavascriptInterface
    public void setDiceShake(boolean enabled, int token) {
      motion.setDiceShake(enabled, token);
    }

    @JavascriptInterface
    public void setRssShake(boolean enabled, int token) {
      motion.setRssShake(enabled, token);
    }

    @JavascriptInterface
    public void setDiceTilt(boolean enabled, int token, boolean absolute) {
      motion.setDiceTilt(enabled, token, absolute);
    }

    @JavascriptInterface
    public void setCardTilt(boolean enabled, int token) {
      motion.setCardTilt(enabled, token);
    }

    @JavascriptInterface
    public void cardHaptic(int token) {
      motion.cardHaptic(token);
    }

    @JavascriptInterface
    public String batteryReading() {
      return motion.batteryReading();
    }

    @JavascriptInterface
    public void setBatteryMotion(boolean enabled, int token) {
      motion.setBatteryMotion(enabled, token);
    }

    @JavascriptInterface
    public boolean tetrisTiltAvailable() {
      return motion.tetrisTiltAvailable();
    }

    @JavascriptInterface
    public void setTetrisTilt(boolean enabled, int token) {
      motion.setTetrisTilt(enabled, token);
    }

    @JavascriptInterface
    public boolean armMediaCapture(String kind, long bytes, int seconds) {
      if (!admitted()
          || !resumed
          || !"/media/".equals(currentPath)
          || (!"image".equals(kind) && !"video".equals(kind))) return false;
      return mediaAccess.arm(kind, bytes, seconds, webGeneration);
    }

    @JavascriptInterface
    public void releaseMediaCapture(String name) {
      dispatch(
          () -> {
            if (onPage("/media/") && capture != null && CaptureProvider.validName(name))
              capture.release(name);
          });
    }

    @JavascriptInterface
    public String launcherSession() {
      return owner == web ? launcherSession : "";
    }

    @JavascriptInterface
    public void launcherSessionRestored() {
      dispatch(
          () -> {
            if (owner != web || !validPage()) return;
            launcherSession = "";
            sessionRestorePending = false;
          });
    }

    @JavascriptInterface
    public String launcherTheme() {
      return !admitted() || nativeLauncher == null ? "" : nativeLauncher.pendingTheme();
    }

    @JavascriptInterface
    public void setLauncherAppearance(String raw, String theme, String language) {
      dispatch(
          () -> {
            if (!onPage("/") && !onPage("/settings/")) return;
            if (nativeHome && !nativeLauncher.pendingTheme().isEmpty()) return;
            nativeLauncher.sync(raw, theme, language);
            if (launcherPageReady && onPage("/") && !nativeHome) showNativeHome();
          });
    }

    @JavascriptInterface
    public void setTheme(
        String theme, String background, boolean light, String accent, String language) {
      dispatch(
          () -> {
            if (!validPage()) return;
            if (nativeHome && !nativeLauncher.pendingTheme().isEmpty()) return;
            nativeLauncher.syncTheme(theme, language);
            if (nativeHome) {
              return;
            }
            currentTheme = light ? "light" : "dark";
            currentLanguage = "it".equals(language) ? "it" : "en";
            int color =
                NativeDialogStyle.hexColor(
                    background, light ? ThemeContract.LIGHT_BG : ThemeContract.DARK_BG);
            dialogBackground = color;
            dialogForeground = light ? Color.BLACK : Color.WHITE;
            dialogAccent = NativeDialogStyle.hexColor(accent, dialogForeground);
            if (NativeDialogStyle.contrastRatio(dialogAccent, dialogBackground) < 4.5)
              dialogAccent = dialogForeground;
            web.setBackgroundColor(color);
            android.view.View root = (android.view.View) web.getParent();
            if (root != null) root.setBackgroundColor(color);
            if (android.os.Build.VERSION.SDK_INT >= 30) {
              android.view.WindowInsetsController controller = getWindow().getInsetsController();
              if (controller == null) return;
              int mask =
                  android.view.WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                      | android.view.WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
              controller.setSystemBarsAppearance(light ? mask : 0, mask);
            }
          });
    }

    @JavascriptInterface
    public String beginExport(String name, String mime, long size) {
      return admitted() && resumed && export != null && validExportPage()
          ? export.begin(name, mime, size, webGeneration)
          : "";
    }

    @JavascriptInterface
    public boolean appendExport(String token, String chunk) {
      return admitted()
          && resumed
          && export != null
          && validExportPage()
          && export.append(token, chunk);
    }

    @JavascriptInterface
    public boolean finishExport(String token) {
      return admitted() && resumed && export != null && validExportPage() && export.finish(token);
    }

    @JavascriptInterface
    public void cancelExport(String token) {
      if (admitted() && export != null) export.cancel(token);
    }

    @JavascriptInterface
    public boolean notificationsReady() {
      return AndroidSystem.notificationsAllowed();
    }

    @JavascriptInterface
    public boolean rssNotificationsReady() {
      return AndroidSystem.rssNotificationsAllowed();
    }

    @JavascriptInterface
    public void requestRssNotifications() {
      dispatch(
          () -> {
            if (!resumed || !onPage("/rss/settings/")) return;
            if (android.os.Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
              boolean asked =
                  getPreferences(MODE_PRIVATE).getBoolean("rssNotificationsRequested", false);
              if (asked
                  && !shouldShowRequestPermissionRationale(Manifest.permission.POST_NOTIFICATIONS))
                openNotificationSettings();
              else {
                getPreferences(MODE_PRIVATE)
                    .edit()
                    .putBoolean("rssNotificationsRequested", true)
                    .apply();
                requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 15);
              }
            } else if (!AndroidSystem.rssNotificationsAllowed()) openNotificationSettings();
            else refreshRssAlerts();
          });
    }

    @JavascriptInterface
    public boolean exactAlarmsReady() {
      return AndroidSystem.exactAlarmsAllowed();
    }

    @JavascriptInterface
    public void requestExactAlarms() {
      dispatch(
          () -> {
            if (resumed
                && notesReminderPage()
                && android.os.Build.VERSION.SDK_INT >= 31
                && !AndroidSystem.exactAlarmsAllowed())
              try {
                startActivity(
                    new Intent(
                        android.provider.Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                        Uri.parse("package:" + getPackageName())));
              } catch (RuntimeException ignored) {
              }
          });
    }

    @JavascriptInterface
    public void requestNotifications() {
      dispatch(
          () -> {
            if (!resumed || !notesReminderPage()) return;
            if (android.os.Build.VERSION.SDK_INT >= 33
                && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                    != PackageManager.PERMISSION_GRANTED) {
              requestPermissions(new String[] {Manifest.permission.POST_NOTIFICATIONS}, 14);
            } else if (!AndroidSystem.notificationsAllowed()) openNotificationSettings();
            else refreshReminderSchedule();
          });
    }

    @JavascriptInterface
    public void notificationSettings() {
      dispatch(
          () -> {
            if (resumed && notesReminderPage()) openNotificationSettings();
          });
    }

    @JavascriptInterface
    public void readNfc(boolean continuous, boolean identifyOnly) {
      dispatch(
          () -> {
            if (resumed && onPage("/nfc/")) nfc.startRead(continuous, identifyOnly);
          });
    }

    @JavascriptInterface
    public void writeNfc(
        String format, String text, String title, boolean replace, boolean initialize) {
      dispatch(
          () -> {
            if (resumed && onPage("/nfc/"))
              nfc.startWrite(format, text, title, replace, initialize);
          });
    }

    @JavascriptInterface
    public String ndefDescribe(String data) {
      return admitted() && "/nfc/".equals(currentPath)
          ? NdefWorkspace.response(() -> NdefWorkspace.describe(NdefWorkspace.decode(data)))
          : NdefWorkspace.error("NFC screen unavailable.");
    }

    @JavascriptInterface
    public String ndefEncode(String format, String text, String title) {
      return admitted() && "/nfc/".equals(currentPath)
          ? NdefWorkspace.response(
              () ->
                  NdefWorkspace.describe(
                      new NdefMessage(NdefFormats.encodeForWrite(format, text, title))))
          : NdefWorkspace.error("NFC screen unavailable.");
    }

    @JavascriptInterface
    public String ndefCombine(String records) {
      return admitted() && "/nfc/".equals(currentPath)
          ? NdefWorkspace.response(() -> NdefWorkspace.combine(records))
          : NdefWorkspace.error("NFC screen unavailable.");
    }

    @JavascriptInterface
    public void writeNdef(String data, boolean replace, boolean initialize) {
      dispatch(
          () -> {
            if (!resumed || !onPage("/nfc/")) return;
            try {
              nfc.startWriteMessage(NdefWorkspace.decode(data), replace, initialize);
            } catch (Exception e) {
              nfc.stop(false);
              nfc.event("idle", "Invalid NDEF message.");
            }
          });
    }

    @JavascriptInterface
    public void emulateNdef(String data) {
      dispatch(
          () -> {
            if (!resumed || !onPage("/nfc/")) return;
            try {
              nfc.startEmulateMessage(NdefWorkspace.decode(data).toByteArray());
            } catch (Exception e) {
              nfc.stop(false);
              nfc.event("idle", "Invalid NDEF message.");
            }
          });
    }

    @JavascriptInterface
    public void stopNfc() {
      dispatch(
          () -> {
            if (onPage("/nfc/")) nfc.stop(true);
          });
    }

    @JavascriptInterface
    public void emulateNfc(String format, String text, String title) {
      dispatch(
          () -> {
            if (resumed && onPage("/nfc/")) nfc.startEmulate(format, text, title);
          });
    }
  }

  private boolean validExportPage() {
    return currentPath.equals("/media/")
        || currentPath.equals("/codes/")
        || currentPath.equals("/nfc/")
        || currentPath.equals("/tools/")
        || currentPath.startsWith("/planner/")
        || currentPath.startsWith("/rss/");
  }

  boolean exportOwner(long generation) {
    return web != null && !rendererRecovering && webGeneration == generation && validExportPage();
  }

  boolean exportPickerAllowed(long generation) {
    return resumed && exportOwner(generation) && validPage();
  }

  void exportResult(long generation, String token, boolean success, String message) {
    runOnUiThread(
        () -> {
          if (exportOwner(generation))
            web.evaluateJavascript(
                "window.peaDownloadComplete&&window.peaDownloadComplete("
                    + JSONObject.quote(token)
                    + ","
                    + success
                    + ","
                    + JSONObject.quote(message)
                    + ")",
                null);
        });
  }

  void chooseExport(Intent intent) {
    startActivityForResult(intent, NativeExport.REQUEST);
  }

  /** Reload a changed policy even if a different Planner page won the navigation race. */
  void refreshPlannerProtection(WebView source) {
    if (web != null && !nativeHome && (source == web || currentPath.startsWith("/planner/")))
      fingerprint.replace(web);
  }

  /** Reauthenticate a suspended protected document before giving it back to the owner. */
  @Override
  protected void onResume() {
    super.onResume();
    bridgeLifecycle++;
    resumed = true;
    fingerprint.resume(web);
    if (onPage("/planner/edit/"))
      web.evaluateJavascript("window.peaNotesSelectionRefresh?.()", null);

    if (nativeHome && web != null && !homeSnapshot.pending()) {
      homeSnapshot.reset();
      scheduleHomeReclaim();
    }
    AndroidSystem.setActive(true);
    AndroidSystem.setNotesRecording("/planner/edit/".equals(currentPath));
    if (web != null && !nativeHome) {
      web.onResume();
      finishMeshHandoff();
      if (onPage("/tools/") && meshRadio != null)
        web.evaluateJavascript(
            "window.peaMeshForeground&&window.peaMeshForeground(" + meshRadio.foreground() + ")",
            null);
      if (onPage("/device/") || sensorCatalogPage())
        web.evaluateJavascript("window.peaMonitorForeground&&window.peaMonitorForeground()", null);
      if (onPage("/games/chance/"))
        web.evaluateJavascript("window.peaDiceForeground&&window.peaDiceForeground()", null);
      if (onPage("/codes/"))
        web.evaluateJavascript("window.peaCardForeground&&window.peaCardForeground()", null);
      if (rssReaderPage())
        web.evaluateJavascript("window.peaRssForeground&&window.peaRssForeground()", null);
      if (notesReminderPage())
        web.evaluateJavascript(
            "window.peaReminderCapabilities&&window.peaReminderCapabilities()", null);
      if (onPage("/rss/settings/"))
        web.evaluateJavascript(
            "window.peaRssNotificationPermission&&window.peaRssNotificationPermission()", null);
    }
    runtime.updateState(resumed, resumed && "/planner/edit/".equals(currentPath));
    if (RuntimeLeaseController.embeddedStarted()
        || runtime.current() != null
        || nativeHome && web == null)
      new Thread(
              () -> {
                try {
                  runtime.restoreSchedules(this::armNativeHomeReminder);
                } catch (Throwable e) {
                  AppDiagnostics.warn("Reschedule failed", e);
                }
              },
              "pea-reschedule")
          .start();
  }

  /** Revoke Planner grants and cover private pixels before backgrounding. */
  @Override
  protected void onPause() {
    fingerprint.pause(web);
    notesSelection.update(false);
    if (laptopAccess != null) laptopAccess.cancelAuthentication();
    bridgeLifecycle++;
    resumed = false;
    if (export != null) export.cancelUnlaunched();
    stopForegroundAcquisition();
    clearMeshNotification();
    meshVisibleRoom = "";
    clearNotesAwake();
    AndroidSystem.setNotesRecording(false);
    AndroidSystem.setActive(false);
    runtime.updateState(resumed, resumed && "/planner/edit/".equals(currentPath));
    if (meshRadio != null && !meshHandoffValid()) {
      if (onPage("/tools/")) meshRadio.background();
      else meshRadio.stop();
    }
    if (onPage("/device/") || sensorCatalogPage())
      web.evaluateJavascript(
          "window.peaMonitorBackground&&window.peaMonitorBackground();window.peaMeasurementBackground&&window.peaMeasurementBackground("
              + meshHandoffValid()
              + ")",
          null);
    if (onPage("/points/") || onPage("/planner/edit/"))
      web.evaluateJavascript("window.peaPointBackground&&window.peaPointBackground()", null);
    if (onPage("/games/chance/"))
      web.evaluateJavascript("window.peaDiceBackground&&window.peaDiceBackground()", null);
    if (onPage("/codes/"))
      web.evaluateJavascript("window.peaCardBackground&&window.peaCardBackground()", null);
    if (rssReaderPage())
      web.evaluateJavascript("window.peaRssBackground&&window.peaRssBackground()", null);
    if (tetrisPage())
      web.evaluateJavascript("window.peaTetrisBackground&&window.peaTetrisBackground()", null);
    nfc.stop(false);
    nfc.event("suspended", "");
    if (web != null) web.onPause();
    super.onPause();
  }

  String local(String en, String it) {
    return "it".equals(currentLanguage) ? it : en;
  }

  int dialogForegroundColor() {
    return dialogForeground;
  }

  void showThemed(android.app.AlertDialog dialog) {
    NativeDialogStyle.show(this, dialog, dialogBackground, dialogForeground, dialogAccent);
  }

  android.app.AlertDialog.Builder dialogBuilder() {
    return NativeDialogStyle.builder(this, currentTheme);
  }

  private boolean jsConfirm(String url, String message, JsResult result) {
    if (!trusted(Uri.parse(url))) {
      result.cancel();
      return true;
    }
    showThemed(
        dialogBuilder()
            .setTitle(local("Confirm", "Conferma"))
            .setMessage(message)
            .setNegativeButton(local("Cancel", "Annulla"), (d, w) -> result.cancel())
            .setPositiveButton(local("OK", "Conferma"), (d, w) -> result.confirm())
            .setOnCancelListener(d -> result.cancel())
            .create());
    return true;
  }

  private boolean jsPrompt(String url, String message, String value, JsPromptResult result) {
    if (!trusted(Uri.parse(url))) {
      result.cancel();
      return true;
    }
    android.app.AlertDialog.Builder builder = dialogBuilder();
    android.widget.EditText input = new android.widget.EditText(builder.getContext());
    input.setText(value == null ? "" : value);
    input.setSelectAllOnFocus(true);
    input.setSingleLine(false);
    FrameLayout content = new FrameLayout(builder.getContext());
    int inset = (int) (24 * getResources().getDisplayMetrics().density);
    content.setPadding(inset, 0, inset, 0);
    content.addView(input, new FrameLayout.LayoutParams(-1, -2));
    android.app.AlertDialog dialog =
        builder
            .setTitle(message)
            .setView(content)
            .setNegativeButton(local("Cancel", "Annulla"), (d, w) -> result.cancel())
            .setPositiveButton(
                local("OK", "Conferma"), (d, w) -> result.confirm(input.getText().toString()))
            .setOnCancelListener(d -> result.cancel())
            .create();
    input.requestFocus();
    dialog
        .getWindow()
        .setSoftInputMode(android.view.WindowManager.LayoutParams.SOFT_INPUT_STATE_ALWAYS_VISIBLE);
    showThemed(dialog);
    return true;
  }

  /** Respect the native privacy curtain before delegating navigation to web content. */
  private void navigateBack() {
    if (fingerprint.suspended()) return;
    if (startupRecovery != null) {
      leaveFailedStartup();
      return;
    }
    if (plannerEntryCover) {
      releasePlannerEntryCover();
      if (web != null) {
        web.stopLoading();
        openRoute("/");
      }
      return;
    }
    if (nativeHome) {
      moveTaskToBack(true);
      return;
    }
    if (rssPlayback.open()) {
      stopRssStream();
      return;
    }
    if (web == null || backPending) return;
    if (!validPage()) {
      moveTaskToBack(true);
      return;
    }
    backPending = true;
    WebView candidate = web;
    long generation = webGeneration;
    candidate.evaluateJavascript(
        "window.peaBack ? window.peaBack() : false",
        value -> {
          if (candidate != web || generation != webGeneration || rendererRecovering) return;
          backPending = false;
          if ("false".equals(value) && onPage("/")) moveTaskToBack(true);
          else if ("false".equals(value) && validPage()) web.loadUrl(ORIGIN + "/");
        });
  }

  @Override
  public Object onRetainNonConfigurationInstance() {
    return notesCapture;
  }

  @Override
  protected void onSaveInstanceState(Bundle state) {
    super.onSaveInstanceState(state);
    if (rendererRecoveryPath != null)
      state.putString("mnml.rendererRecovery", rendererRecoveryPath);
    else {
      // Same-document navigation may not yet have delivered its history
      // callback. Prefer the current trusted WebView URL at save time.
      String current = validPage() ? web.getUrl().substring(ORIGIN.length()) : lastTrustedPage;
      String safe =
          RendererRecoveryPlan.recreationRoute(
              RouteTable.canonical(nativeHome ? "/" : pendingPath != null ? pendingPath : current));
      state.putString("mnml.safeRoute", page(Uri.parse(ORIGIN + safe)) ? safe : "/");
    }
  }

  /** Discard grants and pending prompts before recovering a failed renderer. */
  private void recoverRenderer(WebView failed, boolean crashed) {
    if (rendererRecovering) return;
    fingerprint.leave(null);
    rendererRecovering = true;
    releasePlannerEntryCover();
    currentPath = "";
    webGeneration++;
    invalidateHomeSnapshot();
    notesCapture.clear();
    setIntent(new Intent(Intent.ACTION_MAIN));
    if (nativeHome) {
      nativeHome = false;
      nativeLauncher.release();
    }
    AppDiagnostics.warn(crashed ? "WebView renderer crashed" : "WebView renderer reclaimed");
    // Use the last committed local route, including the note ID from
    // history.replaceState. Do not retain or restore a volatile chat.
    long now = android.os.SystemClock.elapsedRealtime();
    RendererRecoveryPlan plan =
        RendererRecoveryPlan.decide(
            RouteTable.canonical(lastTrustedPage), lastRendererRecovery, now);
    boolean terminal = plan.terminal;
    lastRendererRecovery = now;
    rendererRecoveryPath = plan.route;
    resumed = false;
    backPending = false;
    stopForegroundAcquisition();
    nfc.stop(false);
    if (meshRadio != null) meshRadio.stop();
    clearMeshNotification();
    meshVisibleRoom = "";
    clearNotesAwake();
    AndroidSystem.setNotesRecording(false);
    runtime.updateState(resumed, resumed && "/planner/edit/".equals(currentPath));
    if (export != null) export.cancelPreparation();
    if (capture != null) capture.destroy();
    mediaAccess.rendererGone();
    web = null;
    if (failed.getParent() instanceof android.view.ViewGroup)
      ((android.view.ViewGroup) failed.getParent()).removeView(failed);
    failed.destroy();
    if (terminal) {
      // A repeated launcher failure must not spin through recreations.
      android.widget.TextView message = new android.widget.TextView(this);
      message.setText(
          local(
              "Unable to restore the screen. Tap to retry.",
              "Impossibile ripristinare la schermata. Tocca per riprovare."));
      message.setTextColor(dialogForeground);
      message.setBackgroundColor(dialogBackground);
      message.setPadding(24, 48, 24, 24);
      message.setOnClickListener(
          v -> {
            lastRendererRecovery = 0;
            recreate();
          });
      setContentView(message);
    } else
      ui.post(
          () -> {
            if (!isFinishing() && !isDestroyed()) recreate();
          });
  }

  // API 33+ uses the registered OnBackInvokedCallback in onCreate;
  // this override is the required compatibility path for API 29–32.
  @android.annotation.SuppressLint("GestureBackNavigation")
  @Override
  public void onBackPressed() {
    navigateBack();
  }

  @Override
  public void onTrimMemory(int level) {
    super.onTrimMemory(level);
    if (web != null
        && !resumed
        && level >= android.content.ComponentCallbacks2.TRIM_MEMORY_UI_HIDDEN) {
      if (nativeHome) reclaimHome();
      else web.clearCache(false);
    }
  }

  /** Release activity-scoped capabilities before dismantling the runtime and WebView. */
  @Override
  protected void onDestroy() {
    speech.stop();
    fingerprint.leave(null);
    if (laptopAccess != null) laptopAccess.destroy();
    currentPath = "";
    webGeneration++;
    invalidateHomeSnapshot();
    releasePlannerEntryCover();
    if (nativeLauncher != null) nativeLauncher.release();
    if (BuildConfig.RUNTIME_PILOT) AndroidSystem.nativeHomeTimer(false);
    runtimeAttempt++;
    runtimeConnecting = false;
    clearRuntimeRetry();
    runtime.close();
    stopRssStream();
    if (android.os.Build.VERSION.SDK_INT >= 33 && backCallback != null)
      getOnBackInvokedDispatcher().unregisterOnBackInvokedCallback(backCallback);
    nfc.stop(false);
    mediaAccess.destroy();
    AndroidSystem.setNotesRecording(false);
    if (tetrisTilt != null) tetrisTilt.stop();
    if (diceShake != null) diceShake.stop();
    if (monitorSensors != null) monitorSensors.destroy();
    if (monitorInstruments != null) monitorInstruments.destroy();
    if (measurementCamera != null) measurementCamera.destroy();
    stopHeart();
    if (meshRadio != null) meshRadio.stop();
    clearMeshNotification();
    if (morse != null) morse.destroy();
    if (morseAudio != null) morseAudio.destroy();
    if (capture != null) capture.destroy();
    if (export != null) export.destroy();
    ui.removeCallbacksAndMessages(null);
    if (web != null) {
      web.removeJavascriptInterface("PeaNative");
      web.clearCache(true);
      web.destroy();
      web = null;
    }
    super.onDestroy();
  }
}
