package local.pea.preview;

import android.app.Activity;
import android.graphics.Color;

/** Stateless native dialog presentation using the Activity's current palette. */
final class NativeDialogStyle {
  private NativeDialogStyle() {}

  static int hexColor(String value, int fallback) {
    if (value == null || !value.matches("#[0-9a-fA-F]{6}")) return fallback;
    return Color.parseColor(value);
  }

  static double contrastRatio(int a, int b) {
    double x = Color.luminance(a), y = Color.luminance(b);
    return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
  }

  private static void styleDialogText(
      android.view.View view, int dialogForeground, int dialogAccent) {
    if (view instanceof android.widget.Button) {
      ((android.widget.Button) view).setTextColor(dialogAccent);
    } else if (view instanceof android.widget.TextView) {
      android.widget.TextView text = (android.widget.TextView) view;
      text.setTextColor(dialogForeground);
      if (view instanceof android.widget.EditText) {
        text.setHintTextColor(dialogForeground);
        text.setBackgroundTintList(android.content.res.ColorStateList.valueOf(dialogAccent));
      }
    }
    if (view instanceof android.view.ViewGroup) {
      android.view.ViewGroup group = (android.view.ViewGroup) view;
      for (int i = 0; i < group.getChildCount(); i++)
        styleDialogText(group.getChildAt(i), dialogForeground, dialogAccent);
    }
  }

  static void show(
      Activity activity,
      android.app.AlertDialog dialog,
      int dialogBackground,
      int dialogForeground,
      int dialogAccent) {
    dialog.show();
    android.view.Window window = dialog.getWindow();
    if (window != null) {
      float dp = activity.getResources().getDisplayMetrics().density;
      android.graphics.drawable.GradientDrawable surface =
          new android.graphics.drawable.GradientDrawable();
      surface.setColor(dialogBackground);
      surface.setCornerRadius(4 * dp);
      window.setBackgroundDrawable(
          new android.graphics.drawable.InsetDrawable(surface, (int) (16 * dp)));
      styleDialogText(window.getDecorView(), dialogForeground, dialogAccent);
    }
  }

  static android.app.AlertDialog.Builder builder(Activity activity, String currentTheme) {
    return new android.app.AlertDialog.Builder(
        activity,
        "light".equals(currentTheme)
            ? android.R.style.Theme_Material_Light_Dialog_Alert
            : android.R.style.Theme_Material_Dialog_Alert);
  }
}
