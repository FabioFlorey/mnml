package local.pea.preview;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.os.SystemClock;
import android.webkit.WebView;
import java.lang.reflect.Field;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.json.JSONObject;

/** Opt-in public player acceptance in the isolated test package only. */
final class RssYoutubeSmoke {
  static void run(Instrumentation test) {
    Bundle report = new Bundle();
    if (!test.getTargetContext().getPackageName().endsWith(".runtimepilot")) {
      report.putString("failure", "Only the isolated package may run this fixture");
      test.finish(Activity.RESULT_CANCELED, report);
      return;
    }
    RssYoutubePlayer host = null;
    boolean ok = false;
    try {
      for (String url :
          new String[] {
            "http://127.0.0.1:18765/",
            "file:///data/local/tmp/test",
            "content://fixture/a",
            "https://127.0.0.1/",
            "https://youtube.com.example.org/",
            "https://user@youtube.com/",
            "https://youtube.com:444/"
          }) {
        if (RssYoutubePlayer.allowed(Uri.parse(url))) throw new AssertionError("Unsafe player URL");
      }
      if (!RssYoutubePlayer.allowed(Uri.parse("https://www.youtube-nocookie.com/embed/M7lc1UVf-VE"))
          || !RssYoutubePlayer.allowed(Uri.parse("https://r1.googlevideo.com/video"))
          || RssYoutubePlayer.validId("a/b")
          || !RssYoutubePlayer.validId("M7lc1UVf-VE"))
        throw new AssertionError("Player URL contract");
      report.putString("player_url_boundary", "PASS");
      Intent intent =
          new Intent(Intent.ACTION_MAIN)
              .setClassName(
                  test.getTargetContext().getPackageName(), "local.pea.preview.MainActivity")
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      Activity activity = test.startActivitySync(intent);
      host = new RssYoutubePlayer(activity);
      final RssYoutubePlayer owner = host;
      test.runOnMainSync(() -> owner.show("M7lc1UVf-VE", 0xff111111, 0xffffffff, false));
      Field field = RssYoutubePlayer.class.getDeclaredField("player");
      field.setAccessible(true);
      WebView player = NativeLauncherSmoke.read(test, () -> (WebView) field.get(owner));
      if (!NativeLauncherSmoke.read(
          test,
          () ->
              owner.open()
                  && player != null
                  && !player.getSettings().getAllowFileAccess()
                  && !player.getSettings().getAllowContentAccess()
                  && NativeLauncherSmoke.web((MainActivity) activity) == null))
        throw new AssertionError("Separate player WebView contract");
      report.putString("separate_webview_and_file_access", "PASS");
      long deadline = SystemClock.elapsedRealtime() + 35000;
      String last = "No player response";
      while (SystemClock.elapsedRealtime() < deadline) {
        AtomicReference<String> result = new AtomicReference<>();
        CountDownLatch done = new CountDownLatch(1);
        test.runOnMainSync(
            () ->
                player.evaluateJavascript(
                    "(()=>{const v=document.querySelector('video');if(v)v.muted=true;return"
                        + " JSON.stringify({bridge:typeof"
                        + " window.PeaNative,ready:!!v&&v.readyState>=2,time:v?v.currentTime:0,width:v?v.videoWidth:0,error:!!document.querySelector('.ytp-error-content-wrap')?.getClientRects().length})})()",
                    value -> {
                      result.set(value);
                      done.countDown();
                    }));
        if (!done.await(3, TimeUnit.SECONDS) || result.get() == null) continue;
        Object value = new org.json.JSONTokener(result.get()).nextValue();
        if (!(value instanceof String)) continue;
        JSONObject state = new JSONObject((String) value);
        if (!"undefined".equals(state.getString("bridge")))
          throw new AssertionError("Native app bridge exposed in remote WebView");
        last = state.toString();
        if (state.optBoolean("ready")
            && state.optDouble("time", 0) > 1.0
            && state.optInt("width") > 0) {
          report.putString("public_youtube_video_playback", "PASS");
          ok = true;
          break;
        }
        if (state.optBoolean("error")) break;
        SystemClock.sleep(500);
      }
      report.putString("provider_playback_state", last);
      if (!ok)
        report.putString(
            "public_youtube_video_playback", "NOT VERIFIED: provider did not play fixture");
      test.runOnMainSync(owner::close);
      if (!NativeLauncherSmoke.read(test, () -> !owner.open() && field.get(owner) == null))
        throw new AssertionError("Player was retained after close");
      report.putString("player_release", "PASS");
    } catch (Throwable failure) {
      ok = false;
      report.putString("failure", failure.toString());
    } finally {
      if (host != null) test.runOnMainSync(host::close);
    }
    test.finish(ok ? Activity.RESULT_OK : Activity.RESULT_CANCELED, report);
  }
}
