package local.pea.preview;

import android.content.Context;
import android.os.Binder;
import android.os.IBinder;
import android.os.Parcel;
import android.os.RemoteException;
import com.chaquo.python.PyObject;
import java.io.File;
import java.util.UUID;
import java.util.function.BooleanSupplier;
import org.json.JSONObject;

/** Foreground-service lease; runtime details are not accessible to WebView JavaScript. */
final class LaptopRuntimeLease implements AutoCloseable {
  private final Context context;
  private final LaptopSession.Wifi wifi;
  private final BooleanSupplier admitted;
  private final String session = UUID.randomUUID().toString().replace("-", "");
  private final RuntimeClient remote;
  private PyObject embedded;
  private volatile boolean revoked;

  private final Binder gate =
      new Binder() {
        @Override
        protected boolean onTransact(int code, Parcel data, Parcel reply, int flags)
            throws RemoteException {
          if (code != IBinder.FIRST_CALL_TRANSACTION)
            return super.onTransact(code, data, reply, flags);
          if (Binder.getCallingUid() != android.os.Process.myUid())
            throw new SecurityException("Private laptop gate");
          data.enforceInterface(RuntimeLaptopSession.GATE_DESCRIPTOR);
          if (data.dataAvail() != 0) throw new IllegalArgumentException("Invalid gate query");
          reply.writeNoException();
          boolean ready = false;
          try {
            ready = !revoked && admitted.getAsBoolean() && wifi.ready();
          } catch (RuntimeException ignored) {
          }
          reply.writeInt(ready ? 1 : 0);
          return true;
        }
      };

  LaptopRuntimeLease(
      Context context, LaptopSession.Wifi wifi, BooleanSupplier admitted, Runnable disconnected) {
    this.context = context.getApplicationContext();
    this.wifi = wifi;
    this.admitted = admitted;
    remote =
        BuildConfig.RUNTIME_PILOT
            ? new RuntimeClient(
                context,
                client -> {
                  revoke();
                  disconnected.run();
                })
            : null;
  }

  void start() throws Exception {
    if (revoked || !admitted.getAsBoolean() || !wifi.ready())
      throw new IllegalStateException("Laptop session unavailable");
    if (remote != null) remote.laptopStart(session, wifi.ip, wifi.prefix, gate);
    else {
      File directory = LaptopSession.directory(context);
      embedded = EmbeddedRuntime.prepare(context);
      embedded.callAttr(
          "laptop_start",
          wifi.ip,
          wifi.prefix,
          new File(directory, "server.pem").getAbsolutePath(),
          new File(directory, "server.key").getAbsolutePath());
    }
    if (revoked || !admitted.getAsBoolean())
      throw new IllegalStateException("Laptop session ended");
  }

  JSONObject status() throws Exception {
    if (revoked || !admitted.getAsBoolean() || !wifi.ready())
      return new JSONObject().put("state", "off");
    return new JSONObject(
        remote != null
            ? remote.laptopStatus(session)
            : embedded.callAttr("laptop_status").toString());
  }

  void approve(String challenge, String digits) throws Exception {
    if (revoked || !admitted.getAsBoolean() || !wifi.ready())
      throw new IllegalStateException("Pairing unavailable");
    if (remote != null) remote.laptopApprove(session, challenge, digits);
    else embedded.callAttr("laptop_approve", challenge, digits);
  }

  void revoke() {
    revoked = true;
  }

  @Override
  public void close() {
    revoke();
    try {
      if (remote != null) remote.laptopStop(session);
      else if (embedded != null) embedded.callAttr("laptop_stop");
    } catch (Exception failure) {
      AppDiagnostics.warn("Laptop listener cleanup failed", failure);
    } finally {
      if (remote != null) remote.close();
      embedded = null;
    }
  }
}
