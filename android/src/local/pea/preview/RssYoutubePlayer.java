package local.pea.preview;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.app.Dialog;
import android.content.Intent;
import android.graphics.Color;
import android.graphics.drawable.ColorDrawable;
import android.net.Uri;
import android.view.Gravity;
import android.view.View;
import android.view.WindowManager;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;
import java.io.ByteArrayInputStream;
import java.util.Collections;
import java.util.Locale;

/** Explicit playback of one YouTube embed, never in the privileged app WebView. */
final class RssYoutubePlayer {
  private static final String EMBED_HOST = "www.youtube-nocookie.com";
  private static final String[] PROVIDER_DOMAINS = {
    "youtube.com", "youtube-nocookie.com", "googlevideo.com", "ytimg.com",
    "google.com", "googleapis.com", "gstatic.com", "googleusercontent.com",
    "ggpht.com", "doubleclick.net", "googlesyndication.com", "googleadservices.com"
  };
  private final Activity activity;
  private Dialog dialog;
  private WebView player;
  private FrameLayout stage;
  private View fullScreen;
  private WebChromeClient.CustomViewCallback fullScreenCallback;

  RssYoutubePlayer(Activity activity) {
    this.activity = activity;
  }

  boolean open() {
    return dialog != null;
  }

  private int dp(int value) {
    return Math.round(value * activity.getResources().getDisplayMetrics().density);
  }

  // This player does not need to reach mnml, arbitrary websites or local files.
  // Include YouTube's video, static asset and advertising service domains.
  static boolean allowed(Uri url) {
    if (url == null
        || !"https".equals(url.getScheme())
        || url.getUserInfo() != null
        || (url.getPort() != -1 && url.getPort() != 443)
        || url.getHost() == null) return false;
    String host = url.getHost().toLowerCase(Locale.ROOT);
    for (String domain : PROVIDER_DOMAINS) {
      if (host.equals(domain) || host.endsWith("." + domain)) return true;
    }
    return false;
  }

  static boolean validId(String id) {
    return id != null && id.matches("[A-Za-z0-9_-]{11}");
  }

  private Button button(String text, int color, Runnable action) {
    Button button = new Button(activity);
    button.setText(text);
    button.setTextColor(color);
    button.setBackgroundColor(Color.TRANSPARENT);
    button.setAllCaps(false);
    button.setMinHeight(dp(44));
    button.setOnClickListener(v -> action.run());
    return button;
  }

  @SuppressLint("SetJavaScriptEnabled") // No bridge is attached to this disposable WebView.
  void show(String id, int background, int foreground, boolean italian) {
    if (!validId(id)) throw new IllegalArgumentException("Invalid video");
    close();
    Dialog owner = new Dialog(activity, android.R.style.Theme_Material_NoActionBar);
    dialog = owner;
    owner.getWindow().setBackgroundDrawable(new ColorDrawable(background));
    owner.getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

    LinearLayout root = new LinearLayout(activity);
    root.setOrientation(LinearLayout.VERTICAL);
    root.setBackgroundColor(background);
    LinearLayout header = new LinearLayout(activity);
    header.setGravity(Gravity.CENTER_VERTICAL);
    header.addView(
        button(italian ? "Indietro" : "Back", foreground, this::close),
        new LinearLayout.LayoutParams(0, dp(48), 1));
    header.addView(
        button(
            "YouTube",
            foreground,
            () -> {
              close();
              try {
                activity.startActivity(
                    new Intent(
                        Intent.ACTION_VIEW, Uri.parse("https://www.youtube.com/watch?v=" + id)));
              } catch (android.content.ActivityNotFoundException failure) {
                android.widget.Toast.makeText(
                        activity,
                        italian ? "Video non disponibile" : "Video unavailable",
                        android.widget.Toast.LENGTH_SHORT)
                    .show();
              }
            }),
        new LinearLayout.LayoutParams(0, dp(48), 1));
    root.addView(header, new LinearLayout.LayoutParams(-1, dp(48)));

    stage = new FrameLayout(activity);
    root.addView(stage, new LinearLayout.LayoutParams(-1, 0, 1));
    WebView view = new WebView(activity);
    player = view;
    view.setBackgroundColor(background);
    view.setContentDescription(italian ? "Video YouTube" : "YouTube video");
    WebSettings settings = view.getSettings();
    settings.setJavaScriptEnabled(true);
    settings.setDomStorageEnabled(true);
    settings.setAllowFileAccess(false);
    settings.setAllowContentAccess(false);
    settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
    settings.setSupportMultipleWindows(false);
    settings.setJavaScriptCanOpenWindowsAutomatically(false);
    settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
    // This WebView is created only after the user presses Play in RSS.
    settings.setMediaPlaybackRequiresUserGesture(false);
    CookieManager.getInstance().setAcceptThirdPartyCookies(view, false);
    stage.addView(view, new FrameLayout.LayoutParams(-1, -1));

    TextView error = new TextView(activity);
    error.setTextColor(foreground);
    error.setGravity(Gravity.CENTER);
    error.setText(italian ? "Video non disponibile" : "Video unavailable");
    error.setVisibility(View.GONE);
    root.addView(error, new LinearLayout.LayoutParams(-1, -2));

    view.setWebViewClient(
        new WebViewClient() {
          @Override
          public boolean shouldOverrideUrlLoading(WebView w, WebResourceRequest request) {
            Uri url = request.getUrl();
            if (!allowed(url)) return true;
            return request.isForMainFrame()
                && !(EMBED_HOST.equals(url.getHost()) && ("/embed/" + id).equals(url.getPath()));
          }

          @Override
          public WebResourceResponse shouldInterceptRequest(WebView w, WebResourceRequest request) {
            if (allowed(request.getUrl())) return null;
            return new WebResourceResponse(
                "text/plain",
                "UTF-8",
                403,
                "Forbidden",
                Collections.emptyMap(),
                new ByteArrayInputStream(new byte[0]));
          }

          @Override
          public void onReceivedError(
              WebView w, WebResourceRequest request, android.webkit.WebResourceError failure) {
            if (player == w && request.isForMainFrame()) error.setVisibility(View.VISIBLE);
          }

          @Override
          public void onReceivedHttpError(
              WebView w, WebResourceRequest request, WebResourceResponse response) {
            if (player == w && request.isForMainFrame()) error.setVisibility(View.VISIBLE);
          }

          @Override
          public boolean onRenderProcessGone(WebView w, RenderProcessGoneDetail detail) {
            if (player == w) {
              // No WebView API calls other than destruction after renderer death.
              player = null;
              fullScreenCallback = null;
              if (stage != null) stage.removeView(w);
              w.destroy();
              close();
            }
            return true;
          }
        });
    view.setWebChromeClient(
        new WebChromeClient() {
          @Override
          public void onShowCustomView(View custom, CustomViewCallback callback) {
            if (player != view || fullScreen != null || stage == null) {
              callback.onCustomViewHidden();
              return;
            }
            fullScreen = custom;
            fullScreenCallback = callback;
            stage.addView(custom, new FrameLayout.LayoutParams(-1, -1));
            view.setVisibility(View.GONE);
          }

          @Override
          public void onHideCustomView() {
            hideFullScreen();
          }
        });

    owner.setContentView(root);
    owner.setOnDismissListener(
        ignored -> {
          if (dialog == owner) {
            dialog = null;
            release();
          }
        });
    owner.show();
    owner.getWindow().setLayout(-1, -1);
    view.loadUrl(
        "https://" + EMBED_HOST + "/embed/" + id + "?autoplay=1",
        Collections.singletonMap("Referer", "https://" + activity.getPackageName() + "/"));
  }

  private void hideFullScreen() {
    if (fullScreen != null && stage != null) stage.removeView(fullScreen);
    fullScreen = null;
    WebChromeClient.CustomViewCallback callback = fullScreenCallback;
    fullScreenCallback = null;
    if (player != null) player.setVisibility(View.VISIBLE);
    if (callback != null) callback.onCustomViewHidden();
  }

  private void release() {
    hideFullScreen();
    WebView old = player;
    player = null;
    if (old != null) {
      if (stage != null) stage.removeView(old);
      old.stopLoading();
      old.onPause();
      old.destroy();
    }
    stage = null;
  }

  void close() {
    Dialog old = dialog;
    dialog = null;
    if (old != null) old.dismiss();
    release();
  }
}
