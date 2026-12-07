package local.pea.preview;

import android.content.Context;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.graphics.*;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.RippleDrawable;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.util.Base64;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.widget.*;
import java.io.File;
import java.util.ArrayList;
import org.json.*;

/** Native launcher only. Web storage remains authoritative for app data. */
final class NativeLauncher {
  interface Actions {
    void open(String route);

    void changed();
  }

  static final String[] ROUTES = RouteTable.ROUTES;
  static final String[] EN = RouteTable.EN;
  static final String[] IT = RouteTable.IT;
  static final String[] ICONS = RouteTable.ICONS;
  private final MainActivity activity;
  private final Context viewContext;
  private final Actions actions;
  private final SharedPreferences preferences;
  private JSONObject appearance;
  private String active, language;
  private volatile String pending;
  private FrameLayout view;
  private ScrollView scroll;
  private Bitmap wallpaper;
  private Typeface contentFont, uiFont, titleFont;

  NativeLauncher(MainActivity a, Actions actions) {
    this(a, actions, a);
  }

  NativeLauncher(MainActivity a, Actions actions, Context viewContext) {
    activity = a;
    this.actions = actions;
    this.viewContext = viewContext;
    preferences = a.getSharedPreferences("mnml-native-launcher", Context.MODE_PRIVATE);
    try {
      appearance = new JSONObject(preferences.getString("appearance", "{}"));
    } catch (Exception e) {
      appearance = new JSONObject();
    }
    active = preferences.getString("theme", "dark");
    language = preferences.getString("language", "en");
    pending = preferences.getString("pending", "");
    if (!selectable(active)) active = "dark";
    if (!selectable(pending)) pending = "";
  }

  boolean synchronizedAppearance() {
    return preferences.contains("appearance");
  }

  boolean canStart() {
    return synchronizedAppearance()
        || !new File(activity.getApplicationInfo().dataDir, "app_webview").exists();
  }

  private boolean selectable(String name) {
    return "light".equals(name)
        || "dark".equals(name)
        || "monochrome".equals(name)
        || ("custom".equals(name) || "preset".equals(name)) && palette(name) != null;
  }

  private static boolean hex(String s) {
    return s != null && s.matches("#[0-9a-fA-F]{6}");
  }

  private JSONObject palette(String name) {
    JSONObject p = appearance.optJSONObject(name);
    return p != null
            && hex(p.optString("background"))
            && hex(p.optString("accent"))
            && contrast(
                    Color.parseColor(p.optString("background")),
                    Color.parseColor(p.optString("accent")))
                >= 4.5
        ? p
        : null;
  }

  String pendingTheme() {
    return pending;
  }

  String theme() {
    return active;
  }

  String language() {
    return language;
  }

  // Called only on the UI thread after a trusted local page synchronizes.
  void sync(String raw, String theme, String lang) {
    if (raw == null || raw.length() > 740000) return;
    try {
      JSONObject data = new JSONObject(raw);
      JSONObject out = new JSONObject();
      for (String key : new String[] {"custom", "preset"}) {
        JSONObject p = data.optJSONObject(key);
        if (p != null && hex(p.optString("background")) && hex(p.optString("accent")))
          out.put(
              key,
              new JSONObject()
                  .put("background", p.optString("background"))
                  .put("accent", p.optString("accent")));
      }
      String image = data.optString("wallpaper", "");
      boolean enabled = false;
      JSONArray apps = data.optJSONArray("apps");
      if (apps != null)
        for (int i = 0; i < apps.length(); i++) enabled |= "launcher".equals(apps.optString(i));
      if (enabled && image.length() <= 700000 && image.startsWith("data:image/jpeg;base64,"))
        out.put("wallpaper", image);
      out.put("opacity", Math.max(5, Math.min(30, data.optInt("opacity", 15))));
      appearance = out;
      String value = out.toString();
      if (!value.equals(preferences.getString("appearance", "")))
        preferences.edit().putString("appearance", value).apply();
      syncTheme(theme, lang);
    } catch (JSONException ignored) {
    }
  }

  void syncTheme(String theme, String lang) {
    if (!selectable(theme)) return;
    active = theme;
    language = "it".equals(lang) ? "it" : "en";
    pending = "";
    if (!active.equals(preferences.getString("theme", ""))
        || !language.equals(preferences.getString("language", ""))
        || preferences.contains("pending"))
      preferences
          .edit()
          .putString("theme", active)
          .putString("language", language)
          .remove("pending")
          .apply();
  }

  int background() {
    JSONObject p = palette(active);
    if ("light".equals(active)) return ThemeContract.LIGHT_BG;
    if ("monochrome".equals(active)) return ThemeContract.MONOCHROME_BG;
    return p != null ? Color.parseColor(p.optString("background")) : ThemeContract.DARK_BG;
  }

  int accent() {
    JSONObject p = palette(active);
    if ("light".equals(active)) return ThemeContract.LIGHT_ACCENT;
    if ("monochrome".equals(active)) return ThemeContract.MONOCHROME_ACCENT;
    return p != null ? Color.parseColor(p.optString("accent")) : ThemeContract.DARK_ACCENT;
  }

  static double luminance(int color) {
    double[] rgb = {
      Color.red(color) / 255.0, Color.green(color) / 255.0, Color.blue(color) / 255.0
    };
    for (int i = 0; i < 3; i++)
      rgb[i] = rgb[i] <= .04045 ? rgb[i] / 12.92 : Math.pow((rgb[i] + .055) / 1.055, 2.4);
    return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  }

  private static double contrast(int a, int b) {
    double x = luminance(a), y = luminance(b);
    return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
  }

  boolean light() {
    return luminance(background()) > .179;
  }

  int foreground() {
    if ("light".equals(active)) return ThemeContract.LIGHT_FG;
    if ("dark".equals(active)) return ThemeContract.DARK_FG;
    if ("monochrome".equals(active)) return ThemeContract.MONOCHROME_FG;
    return light() ? Color.BLACK : Color.WHITE;
  }

  private static int mix(int a, int b, double t) {
    return Color.rgb(
        (int) Math.round(Color.red(a) + (Color.red(b) - Color.red(a)) * t),
        (int) Math.round(Color.green(a) + (Color.green(b) - Color.green(a)) * t),
        (int) Math.round(Color.blue(a) + (Color.blue(b) - Color.blue(a)) * t));
  }

  private int muted() {
    if ("light".equals(active)) return ThemeContract.LIGHT_MUTED;
    if ("dark".equals(active)) return ThemeContract.DARK_MUTED;
    if ("monochrome".equals(active)) return ThemeContract.MONOCHROME_MUTED;
    int color = mix(background(), foreground(), .65);
    for (int i = 0; i < 24 && contrast(background(), color) < 4.5; i++)
      color = mix(color, foreground(), .2);
    return contrast(background(), color) < 4.5 ? foreground() : color;
  }

  private int border() {
    return "light".equals(active)
        ? ThemeContract.LIGHT_BORDER
        : "dark".equals(active)
            ? ThemeContract.DARK_BORDER
            : "monochrome".equals(active)
                ? ThemeContract.MONOCHROME_BORDER
                : mix(background(), foreground(), .22);
  }

  private String nextTheme() {
    ArrayList<String> themes =
        new ArrayList<>(java.util.Arrays.asList("light", "dark", "monochrome"));
    if (palette("custom") != null) themes.add("custom");
    return themes.get((themes.indexOf(active) + 1) % themes.size());
  }

  private String nextLabel(String next) {
    if (!"it".equals(language)) return "Switch to " + next + " theme";
    return "Passa al tema "
        + ("light".equals(next)
            ? "chiaro"
            : "dark".equals(next)
                ? "scuro"
                : "monochrome".equals(next) ? "monocromatico" : "personalizzato");
  }

  private void cycle() {
    active = nextTheme();
    pending = active;
    preferences
        .edit()
        .putString("theme", active)
        .putString("language", language)
        .putString("pending", pending)
        .apply();
    actions.changed();
  }

  private int dp(float x) {
    return Math.round(x * viewContext.getResources().getDisplayMetrics().density);
  }

  private TextView text(String value, Typeface font, float size, int color) {
    TextView t = new TextView(viewContext);
    t.setText(value);
    t.setTypeface(font);
    t.setTextColor(color);
    t.setTextSize(TypedValue.COMPLEX_UNIT_SP, size);
    t.setIncludeFontPadding(true);
    t.setGravity(Gravity.CENTER_VERTICAL);
    return t;
  }

  private ImageView icon(String name, int color) {
    ImageView v = new ImageView(viewContext);
    int res;
    switch (name) {
      case "sun":
        res = R.drawable.launcher_sun;
        break;
      case "moon":
        res = R.drawable.launcher_moon;
        break;
      case "monochrome":
        res = R.drawable.launcher_monochrome;
        break;
      case "gear":
        res = R.drawable.launcher_gear;
        break;
      case "mobile_screen":
        res = R.drawable.launcher_mobile_screen;
        break;
      case "compass":
        res = R.drawable.launcher_compass;
        break;
      case "rss":
        res = R.drawable.launcher_rss;
        break;
      case "file_lines":
        res = R.drawable.launcher_file_lines;
        break;
      case "file_pen":
        res = R.drawable.launcher_file_pen;
        break;
      case "qrcode":
        res = R.drawable.launcher_qrcode;
        break;
      case "nfc":
        res = R.drawable.launcher_nfc;
        break;
      case "gamepad":
        res = R.drawable.launcher_gamepad;
        break;
      case "arrow_right":
        res = R.drawable.launcher_arrow_right;
        break;
      default:
        res = 0;
    }
    if (res != 0) {
      Drawable drawable = viewContext.getDrawable(res).mutate();
      drawable.setTint(color);
      v.setImageDrawable(drawable);
    }
    v.setScaleType(ImageView.ScaleType.FIT_CENTER);
    v.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
    return v;
  }

  private FrameLayout action(String icon, String label, Runnable callback) {
    FrameLayout button = new FrameLayout(viewContext);
    button.addView(
        icon(icon, muted()),
        new FrameLayout.LayoutParams(
            dp(LayoutContract.ICON), dp(LayoutContract.ICON), Gravity.CENTER));
    button.setContentDescription(label);
    button.setFocusable(true);
    button.setClickable(true);
    button.setBackground(
        new RippleDrawable(
            ColorStateList.valueOf(0x227f7f7f), null, new ColorDrawable(Color.WHITE)));
    button.setOnClickListener(v -> callback.run());
    return button;
  }

  private View line() {
    View v = new View(viewContext);
    v.setBackgroundColor(border());
    return v;
  }

  private Bitmap decodeWallpaper() {
    if (!"custom".equals(active)) return null;
    String raw = appearance.optString("wallpaper", "");
    if (!raw.startsWith("data:image/jpeg;base64,")) return null;
    try {
      byte[] bytes = Base64.decode(raw.substring(23), Base64.DEFAULT);
      BitmapFactory.Options opts = new BitmapFactory.Options();
      opts.inJustDecodeBounds = true;
      BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
      if (opts.outWidth <= 0
          || opts.outHeight <= 0
          || opts.outWidth > 8192
          || opts.outHeight > 8192) return null;
      int w = viewContext.getResources().getDisplayMetrics().widthPixels,
          h = viewContext.getResources().getDisplayMetrics().heightPixels;
      opts.inSampleSize = 1;
      while (opts.outWidth / (opts.inSampleSize * 2) >= w
              && opts.outHeight / (opts.inSampleSize * 2) >= h
          || ((long) opts.outWidth / opts.inSampleSize) * (opts.outHeight / opts.inSampleSize)
              > 4194304L) opts.inSampleSize *= 2;
      opts.inJustDecodeBounds = false;
      return BitmapFactory.decodeByteArray(bytes, 0, bytes.length, opts);
    } catch (RuntimeException ignored) {
      return null;
    }
  }

  View build() {
    release();
    contentFont = viewContext.getResources().getFont(R.font.syne_mono);
    uiFont = viewContext.getResources().getFont(R.font.pixelify_sans);
    titleFont = viewContext.getResources().getFont(R.font.press_start_2p);
    view = new FrameLayout(viewContext);
    view.setBackgroundColor(background());
    wallpaper = decodeWallpaper();
    if (wallpaper != null) {
      ImageView image = new ImageView(viewContext);
      image.setImageBitmap(wallpaper);
      image.setScaleType(ImageView.ScaleType.CENTER_CROP);
      image.setAlpha(appearance.optInt("opacity", 15) / 100f);
      view.addView(image, new FrameLayout.LayoutParams(-1, -1));
    }
    LinearLayout shell = new LinearLayout(viewContext);
    shell.setOrientation(LinearLayout.VERTICAL);
    view.addView(shell, new FrameLayout.LayoutParams(-1, -1));
    LinearLayout header = new LinearLayout(viewContext);
    header.setGravity(Gravity.CENTER_VERTICAL);
    header.setPadding(
        dp(LayoutContract.EDGE),
        dp(LayoutContract.VERTICAL),
        dp(LayoutContract.EDGE),
        dp(LayoutContract.VERTICAL));
    header.setBackgroundColor(background());
    TextView brand = text("> mnml_", uiFont, 16, foreground());
    SpannableString title = new SpannableString("> mnml_");
    title.setSpan(new ForegroundColorSpan(accent()), 0, 2, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
    brand.setText(title);
    brand.setIncludeFontPadding(false);
    header.addView(brand, new LinearLayout.LayoutParams(0, dp(LayoutContract.TARGET), 1));
    boolean it = "it".equals(language);
    header.addView(
        action("gear", it ? "Impostazioni" : "Settings", () -> actions.open("/settings/")),
        new LinearLayout.LayoutParams(dp(LayoutContract.TARGET), dp(LayoutContract.TARGET)));
    String next = nextTheme(),
        symbol =
            "light".equals(next)
                ? "sun"
                : "dark".equals(next) ? "moon" : "monochrome".equals(next) ? "monochrome" : "gear";
    LinearLayout.LayoutParams themeParams =
        new LinearLayout.LayoutParams(dp(LayoutContract.TARGET), dp(LayoutContract.TARGET));
    themeParams.leftMargin = dp(LayoutContract.GAP);
    header.addView(action(symbol, nextLabel(next), this::cycle), themeParams);
    header.setMinimumHeight(dp(LayoutContract.TARGET + 2 * LayoutContract.VERTICAL));
    shell.addView(header, new LinearLayout.LayoutParams(-1, -2));
    shell.addView(line(), new LinearLayout.LayoutParams(-1, dp(LayoutContract.LINE)));
    scroll = new ScrollView(viewContext);
    scroll.setVerticalScrollBarEnabled(false);
    scroll.setFillViewport(true);
    shell.addView(scroll, new LinearLayout.LayoutParams(-1, 0, 1));
    LinearLayout content =
        new LinearLayout(viewContext) {
          @Override
          protected void onMeasure(int widthSpec, int heightSpec) {
            int width =
                Math.min(View.MeasureSpec.getSize(widthSpec), dp(LayoutContract.MAX_CONTENT));
            super.onMeasure(
                View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY), heightSpec);
          }
        };
    content.setOrientation(LinearLayout.VERTICAL);
    float width = viewContext.getResources().getConfiguration().screenWidthDp;
    if (width <= 0)
      width =
          viewContext.getResources().getDisplayMetrics().widthPixels
              / viewContext.getResources().getDisplayMetrics().density;
    int gutter =
        dp(
            width <= LayoutContract.COMPACT_WIDTH
                ? LayoutContract.COMPACT_GUTTER
                : LayoutContract.GUTTER);
    scroll.setPadding(gutter, 0, gutter, 0);
    scroll.setClipToPadding(false);
    content.setPadding(0, dp(LayoutContract.SECTION_TOP), 0, dp(LayoutContract.GUTTER));
    scroll.addView(
        content, new FrameLayout.LayoutParams(-1, -2, Gravity.TOP | Gravity.CENTER_HORIZONTAL));
    float heading =
        Math.max(
            LayoutContract.HEADING_MIN,
            Math.min(LayoutContract.HEADING_MAX, width * LayoutContract.HEADING_RATIO));
    TextView apps = text(it ? "App" : "Apps", titleFont, heading, foreground());
    apps.setIncludeFontPadding(false);
    apps.setMinimumHeight(dp(LayoutContract.TARGET));
    content.addView(apps, new LinearLayout.LayoutParams(-1, -2));
    content.addView(line(), new LinearLayout.LayoutParams(-1, dp(1)));
    for (int i = 0; i < ROUTES.length; i++) {
      final String route = ROUTES[i];
      LinearLayout row = new LinearLayout(viewContext);
      row.setGravity(Gravity.CENTER_VERTICAL);
      row.setFocusable(true);
      row.setClickable(true);
      row.setBackground(
          new RippleDrawable(
              ColorStateList.valueOf(0x227f7f7f), null, new ColorDrawable(Color.WHITE)));
      row.addView(icon(ICONS[i], foreground()), new LinearLayout.LayoutParams(dp(17), dp(17)));
      TextView label = text((it ? IT : EN)[i], contentFont, 16, foreground());
      LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(0, -2, 1);
      lp.leftMargin = dp(9.6f);
      row.addView(label, lp);
      row.addView(icon("arrow_right", muted()), new LinearLayout.LayoutParams(dp(17), dp(17)));
      row.setContentDescription((it ? IT : EN)[i]);
      label.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
      row.setMinimumHeight(dp(53));
      row.setPadding(0, dp(6), 0, dp(6));
      row.setOnClickListener(v -> actions.open(route));
      content.addView(row, new LinearLayout.LayoutParams(-1, -2));
      content.addView(line(), new LinearLayout.LayoutParams(-1, dp(1)));
    }
    return view;
  }

  int scrollY() {
    return scroll == null ? 0 : scroll.getScrollY();
  }

  void restoreScroll(int y) {
    if (scroll != null)
      scroll.post(
          () -> {
            if (scroll != null) scroll.scrollTo(0, y);
          });
  }

  void freezeForTransition() {
    if (view != null) {
      view.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS);
      freeze(view);
      view.setClickable(true);
      view.setOnTouchListener((v, event) -> true);
    }
  }

  private static void freeze(View node) {
    node.setEnabled(false);
    node.setFocusable(false);
    if (node instanceof android.view.ViewGroup) {
      android.view.ViewGroup group = (android.view.ViewGroup) node;
      for (int i = 0; i < group.getChildCount(); i++) freeze(group.getChildAt(i));
    }
  }

  void release() {
    if (view != null) {
      if (view.getParent() instanceof android.view.ViewGroup)
        ((android.view.ViewGroup) view.getParent()).removeView(view);
      view.removeAllViews();
      view = null;
    }
    // Let the renderer release its drawable before reclaiming the bitmap.
    wallpaper = null;
    scroll = null;
  }
}
