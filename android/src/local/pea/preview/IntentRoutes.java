package local.pea.preview;

import android.net.Uri;

/** Validate notification and paired-browser deep links before navigation. */
final class IntentRoutes {
  private IntentRoutes() {}

  static String fromUri(Uri uri) {
    if (uri == null) return null;
    if ("pea-laptop".equals(uri.getScheme()) && "settings".equals(uri.getSchemeSpecificPart()))
      return "/planner/settings/";
    if ("pea-reminder-view".equals(uri.getScheme())) {
      String[] parts = uri.getSchemeSpecificPart().split(":", -1);
      if (parts.length == 2)
        try {
          return "/planner/reminders/?owner="
              + java.util.UUID.fromString(parts[0])
              + "&id="
              + java.util.UUID.fromString(parts[1]);
        } catch (IllegalArgumentException ignored) {
        }
      return null;
    }
    if ("pea-planner".equals(uri.getScheme())) {
      String[] parts = uri.getSchemeSpecificPart().split(":", -1);
      if ((parts.length == 2 || parts.length == 3)
          && ("task".equals(parts[0]) || "event".equals(parts[0])))
        try {
          return "/planner/"
              + ("task".equals(parts[0]) ? "tasks" : "calendar")
              + "/?id="
              + java.util.UUID.fromString(parts[1])
              + (parts.length == 3 ? "&item=" + java.util.UUID.fromString(parts[2]) : "");
        } catch (IllegalArgumentException ignored) {
        }
      return null;
    }
    if ("pea-note".equals(uri.getScheme())) {
      try {
        return "/planner/edit/?id="
            + java.util.UUID.fromString(uri.getSchemeSpecificPart()).toString();
      } catch (Exception e) {
        return null;
      }
    }
    if ("pea-rss".equals(uri.getScheme())) {
      String[] parts = uri.getSchemeSpecificPart().split(":", -1);
      if (parts.length == 2
          && parts[0].matches("[1-9][0-9]{0,18}")
          && parts[1].matches("[0-9a-f]{64}"))
        try {
          long id = Long.parseLong(parts[0]);
          return "/rss/article/?id=" + id + "&alert=" + parts[1];
        } catch (NumberFormatException ignored) {
        }
    }
    return null;
  }
}
