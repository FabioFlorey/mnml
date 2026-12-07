package local.pea.preview;

import android.app.Activity;
import android.net.Uri;
import android.os.Handler;
import android.webkit.WebView;
import android.widget.Toast;
import com.chaquo.python.Python;
import org.json.JSONObject;

/** Foreground-only RSS playback, including admission and stale async result rejection. */
final class RssPlaybackController implements AutoCloseable {
  interface Host {
    boolean active();

    WebView web();

    RuntimeClient runtime();

    int background();

    int foreground();

    int accent();

    boolean italian();
  }

  private final Activity activity;
  private final Handler ui;
  private final Host host;
  private RssStreamPlayer adaptive;
  private RssYoutubePlayer youtube;
  private long epoch;

  RssPlaybackController(Activity activity, Handler ui, Host host) {
    this.activity = activity;
    this.ui = ui;
    this.host = host;
  }

  private boolean admits(long id) {
    WebView web = host.web();
    return host.active()
        && id > 0
        && web != null
        && web.getUrl() != null
        && String.valueOf(id).equals(Uri.parse(web.getUrl()).getQueryParameter("id"));
  }

  boolean open() {
    return adaptive != null && adaptive.open() || youtube != null && youtube.open();
  }

  void youtube(long id, String videoId) {
    if (!admits(id) || !RssYoutubePlayer.validId(videoId)) return;
    close();
    try {
      youtube = new RssYoutubePlayer(activity);
      youtube.show(videoId, host.background(), host.foreground(), host.italian());
    } catch (RuntimeException failure) {
      close();
      AppDiagnostics.warn("RSS video player unavailable", failure);
      Toast.makeText(
              activity,
              host.italian() ? "Video non disponibile" : "Video unavailable",
              Toast.LENGTH_SHORT)
          .show();
    }
  }

  void stream(long id, String key, String license, int token) {
    if (!admits(id)
        || key == null
        || !key.matches("[a-f0-9]{32}")
        || license == null
        || license.length() > 2048) return;
    close();
    final long generation = epoch;
    WebView web = host.web();
    String page = web.getUrl();
    RuntimeClient client = host.runtime();
    new Thread(
            () -> {
              JSONObject info = null;
              try {
                info =
                    new JSONObject(
                        BuildConfig.RUNTIME_PILOT
                            ? client.stream(id, key)
                            : Python.getInstance()
                                .getModule("apps.rss.backend")
                                .callAttr("stream_info", id, key)
                                .toString());
              } catch (Exception failure) {
                AppDiagnostics.warn("RSS stream metadata unavailable", failure);
              }
              final JSONObject result = info;
              ui.post(
                  () -> {
                    if (generation != epoch
                        || web != host.web()
                        || !admits(id)
                        || !page.equals(web.getUrl())) return;
                    String error = "";
                    try {
                      if (result == null)
                        throw new IllegalStateException("Stream metadata unavailable");
                      adaptive = new RssStreamPlayer(activity);
                      adaptive.start(
                          result.getString("url"),
                          result.getString("kind"),
                          license,
                          result.optString("label"),
                          host.background(),
                          host.foreground(),
                          host.accent(),
                          host.italian(),
                          () -> {});
                    } catch (Exception failure) {
                      close();
                      error = "Stream unavailable";
                    }
                    web.evaluateJavascript(
                        "window.peaRssStreamResult&&window.peaRssStreamResult("
                            + token
                            + ","
                            + JSONObject.quote(error)
                            + ")",
                        null);
                  });
            },
            "mnml-rss-stream")
        .start();
  }

  @Override
  public void close() {
    epoch++;
    if (adaptive != null) {
      adaptive.close();
      adaptive = null;
    }
    if (youtube != null) {
      youtube.close();
      youtube = null;
    }
  }
}
