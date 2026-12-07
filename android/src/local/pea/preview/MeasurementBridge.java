package local.pea.preview;

import android.Manifest;
import android.app.Activity;
import android.webkit.WebView;

/** Optical and acoustic tool admission, sensor coordination and permission routing. */
final class MeasurementBridge {
  interface Host {
    boolean admitted();

    void dispatch(Runnable task);

    boolean onPage(String path);

    boolean resumed();

    String path();

    void stopHeart();

    void heartAwake(boolean awake);

    MonitorSensors sensors();

    MonitorInstruments instruments();

    MeasurementCamera camera();

    WebView web();
  }

  private final Activity activity;
  private final Host host;

  MeasurementBridge(Activity activity, Host host) {
    this.activity = activity;
    this.host = host;
  }

  boolean opticalAllowed() {
    return host.admitted() && "/tools/".equals(host.path()) && host.camera().allowed();
  }

  void requestOpticalPermission() {
    host.dispatch(
        () -> {
          if (host.resumed() && host.onPage("/tools/") && !host.camera().allowed())
            activity.requestPermissions(new String[] {Manifest.permission.CAMERA}, 23);
        });
  }

  void setOpticalSession(String kind, int token) {
    host.dispatch(
        () -> {
          if (!"/tools/".equals(host.path())) return;
          host.camera().stop();
          host.sensors().stop();
          host.instruments().stop();
          host.stopHeart();
          if (!host.resumed()
              || !host.onPage("/tools/")
              || !("pulse".equals(kind) || "dipole".equals(kind))) return;
          MeasurementCamera.Callback update =
              data -> {
                if (!host.resumed() || !host.onPage("/tools/")) {
                  host.camera().stop();
                  return;
                }
                host.web()
                    .evaluateJavascript(
                        ("dipole".equals(kind)
                                ? "window.peaDipoleUpdate&&window.peaDipoleUpdate("
                                : "window.peaOpticalUpdate&&window.peaOpticalUpdate(")
                            + token
                            + ","
                            + data
                            + ")",
                        null);
              };
          if ("dipole".equals(kind)) host.camera().startMagnetic(update);
          else host.camera().start(update);
        });
  }

  boolean acousticAllowed() {
    return host.admitted() && "/tools/".equals(host.path()) && host.instruments().allowed("sound");
  }

  void requestAcousticPermission() {
    host.dispatch(
        () -> {
          if (host.resumed() && host.onPage("/tools/") && !host.instruments().allowed("sound"))
            activity.requestPermissions(new String[] {Manifest.permission.RECORD_AUDIO}, 22);
        });
  }

  void setAcousticSession(String kind, int token) {
    host.dispatch(
        () -> {
          if (!"/tools/".equals(host.path())) return;
          host.camera().stop();
          host.sensors().stop();
          host.instruments().stop();
          host.stopHeart();
          if (!host.resumed()
              || !host.onPage("/tools/")
              || !("room".equals(kind)
                  || "voice".equals(kind)
                  || "pitch".equals(kind)
                  || "pcg".equals(kind))) return;
          if ("pcg".equals(kind)) {
            host.heartAwake(true);
          }
          host.instruments()
              .start(
                  kind,
                  data -> {
                    if (!host.resumed() || !host.onPage("/tools/")) {
                      host.instruments().stop();
                      return;
                    }
                    if ("pcg".equals(kind)
                        && (data.optBoolean("done")
                            || "Permission required".equals(data.optString("state"))
                            || "Microphone unavailable".equals(data.optString("state"))
                            || "Microphone interrupted".equals(data.optString("state")))) {
                      host.heartAwake(false);
                    }
                    host.web()
                        .evaluateJavascript(
                            "window.peaAcousticUpdate&&window.peaAcousticUpdate("
                                + token
                                + ","
                                + data
                                + ")",
                            null);
                  });
        });
  }

  void finishAcousticSession() {
    host.dispatch(
        () -> {
          if (host.resumed() && host.onPage("/tools/")) host.instruments().finishAcoustic();
        });
  }
}
