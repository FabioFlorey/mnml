package local.pea.preview;

import android.os.SystemClock;
import android.util.Log;
import java.util.LinkedHashMap;

/** Bounded, privacy-preserving diagnostics. No user content or raw exception messages. */
final class AppDiagnostics {
    private static final long INTERVAL = 60_000L;
    private static final int CAPACITY = 64;
    private static final LinkedHashMap<String, Long> last = new LinkedHashMap<>();
    private AppDiagnostics() {}
    static synchronized void warn(String operation, Throwable error) {
        String kind = error == null ? "" : " (" + error.getClass().getSimpleName() + ")";
        String key = operation + kind;
        long now = SystemClock.elapsedRealtime();
        Long previous = last.get(key);
        if (previous != null && now - previous < INTERVAL) return;
        last.remove(key);
        if (last.size() >= CAPACITY) last.remove(last.keySet().iterator().next());
        last.put(key, now);
        Log.w("mnml", key);
    }
    static void warn(String operation) { warn(operation, null); }
}
