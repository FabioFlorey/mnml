package local.pea.preview;

import android.content.Context;
import android.os.IBinder;
import android.os.Parcel;
import com.chaquo.python.PyObject;
import java.io.File;

/** Runtime-process owner of the only TLS listener and pairing state. */
public final class RuntimeLaptopSession {
  static final String GATE_DESCRIPTOR = "local.pea.preview.LaptopNetworkGate.v1";
  private static String session;
  private static NetworkGate gate;
  private static IBinder.DeathRecipient death;
  private static PyObject runtime;

  private RuntimeLaptopSession() {}

  static boolean validSession(String value) {
    return value != null && value.matches("[a-f0-9]{32}");
  }

  /** Public only for Chaquopy's Java callback. No exported Android component. */
  public static final class NetworkGate {
    private final IBinder remote;
    private final LaptopSession.Wifi wifi;
    private volatile boolean revoked;
    private final java.util.concurrent.atomic.AtomicBoolean cleanupQueued =
        new java.util.concurrent.atomic.AtomicBoolean();
    private volatile Runnable cleanup;

    NetworkGate(IBinder remote, LaptopSession.Wifi wifi) {
      this.remote = remote;
      this.wifi = wifi;
    }

    public boolean ready() {
      if (revoked) return false;
      boolean admitted = check();
      if (!admitted) invalidate();
      return admitted && !revoked;
    }

    private boolean check() {
      if (!remote.isBinderAlive()) return false;
      Parcel data = Parcel.obtain(), reply = Parcel.obtain();
      try {
        if (!wifi.ready()) return false;
        data.writeInterfaceToken(GATE_DESCRIPTOR);
        if (!remote.transact(IBinder.FIRST_CALL_TRANSACTION, data, reply, 0)) return false;
        reply.readException();
        return reply.readInt() == 1;
      } catch (Exception failure) {
        return false;
      } finally {
        data.recycle();
        reply.recycle();
      }
    }

    void invalidate() {
      revoked = true;
      Runnable action = cleanup;
      if (action != null && cleanupQueued.compareAndSet(false, true))
        new Thread(action, "mnml-laptop-revoke").start();
    }

    void revoke() {
      revoked = true;
    }
  }

  static synchronized void start(
      Context context, String lease, String address, int prefix, IBinder remoteGate)
      throws Exception {
    if (session != null) {
      if (gate != null && gate.ready())
        throw new IllegalStateException("Laptop session already exists");
      stop(session);
    }
    LaptopSession.Wifi wifi = LaptopSession.wifi(context);
    if (wifi == null
        || !wifi.ip.equals(address)
        || wifi.prefix != prefix
        || !LaptopSession.configured(context, wifi))
      throw new IllegalStateException("Wi-Fi or certificate changed");
    NetworkGate candidate = new NetworkGate(remoteGate, wifi);
    if (!candidate.ready())
      throw new IllegalStateException("Laptop foreground service unavailable");
    candidate.cleanup =
        () -> {
          try {
            stop(lease);
          } catch (Exception failure) {
            AppDiagnostics.warn("Laptop lease cleanup failed", failure);
          }
        };
    IBinder.DeathRecipient ended = candidate::invalidate;
    remoteGate.linkToDeath(ended, 0);
    session = lease;
    gate = candidate;
    death = ended;
    try {
      runtime = EmbeddedRuntime.prepare(context);
      File directory = LaptopSession.directory(context);
      runtime.callAttr(
          "laptop_start",
          address,
          prefix,
          new File(directory, "server.pem").getAbsolutePath(),
          new File(directory, "server.key").getAbsolutePath(),
          candidate);
      if (!candidate.ready()) throw new IllegalStateException("Laptop lease revoked");
    } catch (Exception | Error failure) {
      try {
        stop(lease);
      } catch (Exception cleanup) {
        failure.addSuppressed(cleanup);
      }
      throw failure;
    }
  }

  static synchronized String status(String lease) {
    if (!lease.equals(session) || gate == null || !gate.ready() || runtime == null)
      return "{\"state\":\"off\"}";
    return runtime.callAttr("laptop_status").toString();
  }

  static synchronized void approve(String lease, String challenge, String digits) {
    if (!lease.equals(session) || gate == null || !gate.ready() || runtime == null)
      throw new IllegalStateException("Pairing unavailable");
    runtime.callAttr("laptop_approve", challenge, digits);
  }

  static synchronized void stop(String lease) {
    if (!lease.equals(session)) return;
    NetworkGate old = gate;
    PyObject owner = runtime;
    IBinder.DeathRecipient recipient = death;
    if (old != null) {
      old.revoke();
      if (recipient != null) {
        try {
          old.remote.unlinkToDeath(recipient, 0);
        } catch (java.util.NoSuchElementException ignored) {
        }
      }
    }
    session = null;
    gate = null;
    death = null;
    runtime = null;
    if (owner != null) owner.callAttr("laptop_stop");
  }
}
