package local.pea.preview;

import java.util.Arrays;
import java.util.HashSet;
import java.util.Iterator;
import java.util.Set;
import org.json.JSONObject;

/** Allowlisted, bounded navigation metadata only; never editor or record state. */
final class LauncherSessionSnapshot {
  /** Prevent construction of this stateless codec. */
  private LauncherSessionSnapshot() {}

  private static final int SESSION_LIMIT = 512 * 1024;
  private static final Set<String> SESSION_KEYS =
      new HashSet<>(
          Arrays.asList(
              "mnml-view-position-v1",
              "rss-reading-context",
              "notes-reading-order",
              "notes-return"));

  /**
   * Return a script that captures only allowlisted session navigation strings within the character
   * limit.
   */
  static String captureScript() {
    return "(()=>{try{const"
               + " keys=['mnml-view-position-v1','rss-reading-context','notes-reading-order','notes-return'];const"
               + " out={};for(const key of keys){const"
               + " value=sessionStorage.getItem(key);if(value!==null)out[key]=value;}const"
               + " raw=JSON.stringify(out);return raw.length<=524288?raw:null;}catch{return"
               + " null;}})()";
  }

  /**
   * Decode and validate the WebView JSON-encoded snapshot; reject unknown keys, non-string values
   * and oversized state.
   */
  static String decode(String encoded) throws org.json.JSONException {
    Object result = new org.json.JSONTokener(encoded == null ? "null" : encoded).nextValue();
    if (!(result instanceof String) || ((String) result).length() > SESSION_LIMIT)
      throw new IllegalArgumentException();
    JSONObject parsed = new JSONObject((String) result);
    Iterator<String> keys = parsed.keys();
    while (keys.hasNext()) {
      String key = keys.next();
      if (!SESSION_KEYS.contains(key) || !(parsed.get(key) instanceof String))
        throw new IllegalArgumentException();
    }
    return parsed.toString();
  }
}
