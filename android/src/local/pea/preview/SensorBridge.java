package local.pea.preview;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.webkit.WebView;

/** Sensor catalog and instrument admission, acquisition, and permission routing. */
final class SensorBridge {
  interface Host {
    boolean admitted();

    void dispatch(Runnable task);

    boolean sensorCatalogPath();

    boolean sensorCatalogPage();

    boolean onPage(String path);

    boolean resumed();

    String path();

    void stopHeart();

    MonitorSensors sensors();

    MonitorInstruments instruments();

    MeasurementCamera camera();

    WebView web();
  }

  private final Activity activity;
  private final Host host;

  SensorBridge(Activity activity, Host host) {
    this.activity = activity;
    this.host = host;
  }

  String sensorResearchProfile() {
    return host.admitted()
            && "/tools/".equals(host.path())
            && "Google".equalsIgnoreCase(android.os.Build.MANUFACTURER)
            && "shiba".equals(android.os.Build.DEVICE)
        ? "shiba"
        : "";
  }

  void setMonitorSensors(boolean enabled, int token) {
    host.dispatch(
        () -> {
          if (host.sensors() == null || !host.sensorCatalogPath()) return;
          host.sensors().stop();
          host.instruments().stop();
          host.stopHeart();
          if (!enabled || !host.resumed() || !host.sensorCatalogPage()) return;
          host.sensors()
              .start(
                  json -> {
                    if (!host.resumed() || !host.sensorCatalogPage()) {
                      host.sensors().stop();
                      return;
                    }
                    host.web()
                        .evaluateJavascript(
                            "window.peaMonitorSensors&&window.peaMonitorSensors("
                                + token
                                + ","
                                + json
                                + ")",
                            null);
                  });
        });
  }

  void selectMonitorSensor(int id, boolean enabled) {
    host.dispatch(
        () -> {
          if (host.resumed() && host.sensorCatalogPage() && host.sensors() != null)
            host.sensors().select(id, enabled);
        });
  }

  void measureSensorOnce(int id) {
    host.dispatch(
        () -> {
          if (host.resumed() && host.sensorCatalogPage() && host.sensors() != null)
            host.sensors().measureOnce(id);
        });
  }

  void testSensorOutput(int id) {
    host.dispatch(
        () -> {
          if (host.resumed() && host.sensorCatalogPage() && host.sensors() != null)
            host.sensors().testOutput(id);
        });
  }

  void requestSensorStreamPermission(int id) {
    host.dispatch(
        () -> {
          if (!host.resumed() || !host.sensorCatalogPage() || host.sensors() == null) return;
          String permission = host.sensors().streamPermission(id);
          if (permission == null
              || activity.checkSelfPermission(permission) == PackageManager.PERMISSION_GRANTED)
            return;
          String[] requested =
              Manifest.permission.ACCESS_FINE_LOCATION.equals(permission)
                  ? new String[] {
                    Manifest.permission.ACCESS_FINE_LOCATION,
                    Manifest.permission.ACCESS_COARSE_LOCATION
                  }
                  : new String[] {permission};
          activity.requestPermissions(requested, 42);
        });
  }

  boolean monitorToolAllowed(String tool) {
    return host.admitted()
        && "/tools/".equals(host.path())
        && ("gps".equals(tool) || "sound".equals(tool) || "spectrum".equals(tool))
        && host.instruments().allowed(tool);
  }

  void requestMonitorToolPermission(String tool) {
    host.dispatch(
        () -> {
          if (!host.resumed()
              || !host.onPage("/tools/")
              || !("gps".equals(tool) || "sound".equals(tool) || "spectrum".equals(tool))
              || host.instruments().allowed(tool)) return;
          boolean gps = "gps".equals(tool);
          String permission =
              gps ? Manifest.permission.ACCESS_FINE_LOCATION : Manifest.permission.RECORD_AUDIO;
          String key = "monitorToolPermission-" + tool;
          if (activity.getPreferences(Activity.MODE_PRIVATE).getBoolean(key, false)
              && !activity.shouldShowRequestPermissionRationale(permission)) {
            try {
              activity.startActivity(
                  new Intent(
                      android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                      Uri.parse("package:" + activity.getPackageName())));
            } catch (RuntimeException ignored) {
            }
          } else {
            activity.getPreferences(Activity.MODE_PRIVATE).edit().putBoolean(key, true).apply();
            activity.requestPermissions(
                gps
                    ? new String[] {
                      Manifest.permission.ACCESS_FINE_LOCATION,
                      Manifest.permission.ACCESS_COARSE_LOCATION
                    }
                    : new String[] {permission},
                gps ? 19 : 20);
          }
        });
  }

  void setMonitorTool(String tool, int token) {
    host.dispatch(
        () -> {
          if (!"/tools/".equals(host.path())
              || host.sensors() == null
              || host.instruments() == null) return;
          host.sensors().stop();
          host.instruments().stop();
          host.camera().stop();
          host.stopHeart();
          if (!host.resumed() || !host.onPage("/tools/") || tool == null || tool.isEmpty()) return;
          if ("gps".equals(tool) || "sound".equals(tool) || "spectrum".equals(tool)) {
            host.instruments()
                .start(
                    tool,
                    data -> {
                      if (!host.resumed() || !host.onPage("/tools/")) {
                        host.instruments().stop();
                        return;
                      }
                      host.web()
                          .evaluateJavascript(
                              "window.peaMonitorTool&&window.peaMonitorTool("
                                  + token
                                  + ","
                                  + data.toString()
                                  + ")",
                              null);
                    });
            if ("gps".equals(tool) || "sound".equals(tool)) {
              int gravity =
                  host.sensors()
                      .firstAvailable(
                          android.hardware.Sensor.TYPE_GRAVITY,
                          android.hardware.Sensor.TYPE_ACCELEROMETER);
              if (gravity >= 0)
                host.sensors()
                    .start(
                        json -> {
                          if (!host.resumed() || !host.onPage("/tools/")) {
                            host.sensors().stop();
                            return;
                          }
                          int rotation =
                              activity.getWindowManager().getDefaultDisplay().getRotation();
                          host.web()
                              .evaluateJavascript(
                                  "window.peaInstrumentPose&&window.peaInstrumentPose("
                                      + token
                                      + ","
                                      + json
                                      + ","
                                      + rotation
                                      + ")",
                                  null);
                        },
                        new int[] {gravity},
                        false,
                        false);
            }
            return;
          }
          int[] types = InstrumentSensorPlan.select(host.sensors(), tool);
          if (types == null) return;
          host.sensors()
              .start(
                  json -> {
                    if (!host.resumed() || !host.onPage("/tools/")) {
                      host.sensors().stop();
                      return;
                    }
                    int rotation = activity.getWindowManager().getDefaultDisplay().getRotation();
                    host.web()
                        .evaluateJavascript(
                            "window.peaMonitorToolSensors&&window.peaMonitorToolSensors("
                                + token
                                + ","
                                + json
                                + ","
                                + rotation
                                + ")",
                            null);
                  },
                  types,
                  "vibration".equals(tool),
                  "magnetic_ac".equals(tool));
        });
  }
}
