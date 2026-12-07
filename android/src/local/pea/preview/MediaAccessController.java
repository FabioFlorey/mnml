package local.pea.preview;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.webkit.PermissionRequest;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebView;
import java.util.ArrayList;
import java.util.List;

/** Document-bound media picker and camera/microphone permission ownership. */
final class MediaAccessController {
  static final int PICK_IMAGE = 11, CAMERA = 13;

  interface Host {
    boolean current(WebView view);

    boolean resumed();

    boolean validPage();

    boolean capturePage();

    boolean trusted(Uri uri);

    boolean onPage(String path);

    long generation();

    NativeCapture capture();
  }

  private final Activity activity;
  private final Host host;
  private ValueCallback<Uri[]> chooser;
  private boolean chooserOutstanding;
  private PermissionRequest pendingCamera;
  private boolean cameraPermissionOutstanding;
  private long cameraPermissionGeneration;
  private CaptureRequest armedCapture;

  private static final class CaptureRequest {
    final String kind;
    final long bytes, generation, until;
    final int seconds;

    CaptureRequest(String kind, long bytes, int seconds, long generation) {
      this.kind = kind;
      this.bytes = bytes;
      this.seconds = seconds;
      this.generation = generation;
      this.until = android.os.SystemClock.elapsedRealtime() + 5000;
    }
  }

  MediaAccessController(Activity activity, Host host) {
    this.activity = activity;
    this.host = host;
  }

  synchronized boolean arm(String kind, long bytes, int seconds, long generation) {
    if (!host.resumed()
        || generation != host.generation()
        || !("image".equals(kind) || "video".equals(kind))) return false;
    armedCapture = new CaptureRequest(kind, bytes, seconds, generation);
    return true;
  }

  private synchronized CaptureRequest consume() {
    CaptureRequest result = armedCapture;
    armedCapture = null;
    return result;
  }

  void disarm() {
    consume();
  }

  boolean busy() {
    return chooserOutstanding
        || chooser != null
        || pendingCamera != null
        || cameraPermissionOutstanding;
  }

  boolean choose(WebView view, ValueCallback<Uri[]> cb, WebChromeClient.FileChooserParams params) {
    if (!host.current(view)
        || !host.resumed()
        || !host.validPage()
        || chooserOutstanding
        || (host.capture() != null && host.capture().busy())) {
      cb.onReceiveValue(null);
      return true;
    }
    CaptureRequest armed = consume();
    if (host.onPage("/media/")
        && armed != null
        && host.capture() != null
        && armed.generation == host.generation()
        && android.os.SystemClock.elapsedRealtime() <= armed.until) {
      String[] types = params.getAcceptTypes();
      boolean match = false;
      for (String group : types)
        for (String type : group.split(","))
          if (type.trim().startsWith(armed.kind + "/")) match = true;
      if (match) {
        host.capture().start("video".equals(armed.kind), armed.bytes, armed.seconds, cb);
        return true;
      }
    }
    chooser = cb;
    chooserOutstanding = true;
    Intent i =
        new Intent(Intent.ACTION_OPEN_DOCUMENT)
            .setType("*/*")
            .addCategory(Intent.CATEGORY_OPENABLE);
    java.util.List<String> types = new ArrayList<>();
    for (String group : params.getAcceptTypes())
      for (String type : group.split(",")) {
        type = type.trim();
        if (type.matches("[a-zA-Z0-9.+-]+/[a-zA-Z0-9.*+-]+")) types.add(type);
      }
    if (types.size() == 1) i.setType(types.get(0));
    else if (!types.isEmpty()) i.putExtra(Intent.EXTRA_MIME_TYPES, types.toArray(new String[0]));
    try {
      activity.startActivityForResult(i, PICK_IMAGE);
    } catch (RuntimeException e) {
      chooserOutstanding = false;
      chooser = null;
      cb.onReceiveValue(null);
    }
    return true;
  }

  void permission(WebView chromeOwner, PermissionRequest request) {
    if (!host.current(chromeOwner)
        || !host.resumed()
        || !host.trusted(request.getOrigin())
        || !host.capturePage()) {
      request.deny();
      return;
    }
    List<String> needed = new ArrayList<>();
    for (String resource : request.getResources()) {
      String permission;
      if (PermissionRequest.RESOURCE_VIDEO_CAPTURE.equals(resource)
          && !host.onPage("/planner/edit/")
          && !host.onPage("/tools/")) permission = Manifest.permission.CAMERA;
      else if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource) && !host.onPage("/codes/"))
        permission = Manifest.permission.RECORD_AUDIO;
      else {
        request.deny();
        return;
      }
      if (activity.checkSelfPermission(permission) != PackageManager.PERMISSION_GRANTED
          && !needed.contains(permission)) needed.add(permission);
    }
    if (needed.isEmpty()) request.grant(request.getResources());
    else {
      if (cameraPermissionOutstanding) {
        request.deny();
        return;
      }
      pendingCamera = request;
      cameraPermissionGeneration = host.generation();
      cameraPermissionOutstanding = true;
      try {
        activity.requestPermissions(needed.toArray(new String[0]), CAMERA);
      } catch (RuntimeException e) {
        cameraPermissionOutstanding = false;
        pendingCamera = null;
        request.deny();
      }
    }
  }

  void permissionCancelled(PermissionRequest request) {
    if (pendingCamera == request) pendingCamera = null;
  }

  void permissionResult(int[] results) {
    cameraPermissionOutstanding = false;
    PermissionRequest request = pendingCamera;
    pendingCamera = null;
    if (request == null) return;
    boolean granted = results.length > 0;
    for (int result : results) granted &= result == PackageManager.PERMISSION_GRANTED;
    if (granted
        && cameraPermissionGeneration == host.generation()
        && host.capturePage()
        && host.trusted(request.getOrigin())) request.grant(request.getResources());
    else request.deny();
  }

  void pickerResult(Uri uri) {
    chooserOutstanding = false;
    ValueCallback<Uri[]> cb = chooser;
    chooser = null;
    if (cb != null) cb.onReceiveValue(uri == null ? null : new Uri[] {uri});
  }

  void cancelChooser() {
    if (chooser != null) {
      ValueCallback<Uri[]> cb = chooser;
      chooser = null;
      cb.onReceiveValue(null);
    }
  }

  void cancelPermission() {
    if (pendingCamera != null) {
      pendingCamera.deny();
      pendingCamera = null;
    }
  }

  void rendererGone() {
    disarm();
    chooser = null;
    pendingCamera = null;
  }

  void destroy() {
    disarm();
    cancelChooser();
    cancelPermission();
  }
}
