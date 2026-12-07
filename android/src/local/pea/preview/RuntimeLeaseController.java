package local.pea.preview;

import android.content.Context;
import android.os.Handler;
import com.chaquo.python.Python;
import java.io.File;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.function.BooleanSupplier;
import java.util.function.Consumer;

/**
 * Owns a foreground runtime lease and ordered control work. The Activity supplies UI admission;
 * this class never owns WebViews, page identity, user permissions or mutable document state.
 */
final class RuntimeLeaseController implements AutoCloseable {
  private static volatile String sessionToken;
  private final Context context;
  private final Handler ui;
  private final Consumer<RuntimeClient> disconnected;
  private volatile RuntimeClient remote;
  private final ExecutorService state = Executors.newSingleThreadExecutor();
  private final ExecutorService admission = Executors.newSingleThreadExecutor();

  RuntimeLeaseController(Context context, Handler ui, Consumer<RuntimeClient> disconnected) {
    this.context = context;
    this.ui = ui;
    this.disconnected = disconnected;
  }

  RuntimeClient current() {
    return remote;
  }

  static boolean embeddedStarted() {
    return sessionToken != null;
  }

  synchronized RuntimeClient lease() {
    if (remote == null) {
      remote =
          new RuntimeClient(
              context.getApplicationContext(),
              client -> ui.post(() -> disconnected.accept(client)));
    }
    return remote;
  }

  synchronized void release() {
    RuntimeClient old = remote;
    remote = null;
    if (old != null) old.close();
  }

  void updateState(boolean active, boolean recording) {
    if (!BuildConfig.RUNTIME_PILOT) return;
    RuntimeClient client = remote;
    if (client == null || state.isShutdown()) return;
    long sequence = RuntimeClient.nextStateSequence();
    state.execute(
        () -> {
          try {
            if (client == remote) client.stateAt(sequence, active, recording);
          } catch (Exception failure) {
            AppDiagnostics.warn("Runtime state unavailable", failure);
          }
        });
  }

  void restoreSchedules(Runnable homeReminder) throws Exception {
    if (!BuildConfig.RUNTIME_PILOT) {
      EmbeddedRuntime.restoreSchedules(context.getApplicationContext());
      return;
    }
    RuntimeClient client = remote;
    if (client != null) {
      client.restore();
      return;
    }
    // Scheduler entry points retain their own binding. Do not initialize a
    // new data directory just to display an empty launcher.
    if (!new File(context.getFilesDir(), "pea-data").exists()) return;
    try (RuntimeClient temporary = new RuntimeClient(context.getApplicationContext())) {
      temporary.restore();
    }
    homeReminder.run();
  }

  void connect(Runnable operation) {
    if (BuildConfig.RUNTIME_PILOT) admission.execute(operation);
    else new Thread(operation, "pea-startup").start();
  }

  // UI-thread admission is checked both before and after the Binder call.
  // A stale completion must never close a lease reused by a reopened view.
  void drain(RuntimeClient client, long sequence, BooleanSupplier allowed, Runnable complete) {
    if (client != remote || admission.isShutdown() || !allowed.getAsBoolean()) return;
    admission.execute(
        () -> {
          boolean idle = false;
          try {
            idle = client.drain(sequence);
          } catch (Exception failure) {
            AppDiagnostics.warn("Runtime drain unavailable", failure);
          }
          final boolean drained = idle;
          ui.post(
              () -> {
                if (client != remote || admission.isShutdown() || !allowed.getAsBoolean()) return;
                if (drained) {
                  release();
                  complete.run();
                } else {
                  ui.postDelayed(() -> drain(client, sequence, allowed, complete), 1000);
                }
              });
        });
  }

  @Override
  public void close() {
    release();
    state.shutdownNow();
    admission.shutdownNow();
  }

  static synchronized String startEmbedded(android.content.Context context) {
    if (sessionToken != null) return sessionToken;
    EmbeddedRuntime.prepare(context);
    byte[] random = new byte[32];
    new java.security.SecureRandom().nextBytes(random);
    String token = HexStrings.boundedUppercase(random);
    Python.getInstance()
        .getModule("pea_runtime")
        .callAttr(
            "start",
            context.getFilesDir().getAbsolutePath(),
            context.getApplicationInfo().nativeLibraryDir,
            token,
            BuildConfig.RUNTIME_PORT);
    sessionToken = token;
    return token;
  }
}
