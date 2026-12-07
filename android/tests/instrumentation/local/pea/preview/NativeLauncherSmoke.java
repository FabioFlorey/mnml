package local.pea.preview;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Intent;
import android.database.sqlite.SQLiteDatabase;
import android.os.Bundle;
import android.os.SystemClock;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.WebView;
import com.chaquo.python.Python;
import java.io.File;
import java.lang.reflect.Field;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.BooleanSupplier;

/** Production launcher integration. No user Notes or RSS records are read. */
final class NativeLauncherSmoke {
  static void run(Instrumentation test) {
    Bundle report = new Bundle();
    MainActivity activity = null;
    String oldTheme = null;
    try {
      if (test.getTargetContext()
          .getSystemService(android.app.KeyguardManager.class)
          .isDeviceLocked()) {
        report.putString(
            "blocked",
            "Device locked; native foreground verification requires an unlocked handset");
        test.finish(Activity.RESULT_CANCELED, report);
        return;
      }
      snapshotFixtures();
      report.putString("snapshot_codec_bounds_and_allowlist", "PASS");
      schedulerFixtures(test);
      report.putString("scheduler_metadata_gates", "PASS");
      Intent intent =
          new Intent(Intent.ACTION_MAIN)
              .setClassName(
                  test.getTargetContext().getPackageName(), "local.pea.preview.MainActivity")
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      activity = (MainActivity) test.startActivitySync(intent);
      final MainActivity a = activity;
      test.runOnMainSync(
          () ->
              a.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON));
      await(() -> home(test, a), "Native launcher");
      SystemClock.sleep(1200);
      boolean noWeb = read(test, () -> web(a) == null);
      NativeSchedule.Plan plan =
          NativeSchedule.plan(
              new File(test.getTargetContext().getFilesDir(), "pea-data"),
              AndroidSystem.notificationsAllowed(),
              System.currentTimeMillis() / 1000);
      report.putString("schedule_requires_runtime", String.valueOf(plan.requiresRuntime));
      report.putString("cold_webview_deferred", String.valueOf(noWeb));
      report.putString("cold_python_not_started", String.valueOf(!Python.isStarted()));
      if (!noWeb)
        throw new AssertionError(
            "Cold launcher unexpectedly created WebView (sync appearance first)");
      oldTheme = read(test, () -> launcher(a).theme());
      String old = oldTheme;
      // Navigate by the actual accessible native row. Do not fetch
      // personal records through JS; verify document identity only.
      click(test, a, "Settings", "Impostazioni");
      await(() -> ready(test, a, "/settings/"), "Settings");
      String theme = js(test, a, "PeaAppearance.current()");
      if (!theme.equals(org.json.JSONObject.quote(old)))
        throw new AssertionError("Initial theme mismatch");
      report.putString("appearance_migration", "PASS");
      backHome(test, a);
      String next =
          read(
              test,
              () -> {
                View button =
                    findPrefix(a.getWindow().getDecorView(), "Switch to ", "Passa al tema ");
                if (button == null || !button.performClick())
                  throw new AssertionError("Native theme control missing");
                return launcher(a).theme();
              });
      if (next.equals(old)) throw new AssertionError("Theme did not cycle");
      click(test, a, "Settings", "Impostazioni");
      await(() -> ready(test, a, "/settings/"), "Settings after native theme change");
      if (!js(test, a, "PeaAppearance.current()").equals(org.json.JSONObject.quote(next)))
        throw new AssertionError("Native theme did not reach WebView");
      // Restore the original selection, keeping the exact existing
      // palettes, wallpaper, preferences and language.
      js(
          test,
          a,
          "PeaAppearance.select(" + org.json.JSONObject.quote(old) + ");PeaAppearance.current()");
      await(() -> read(test, () -> old.equals(launcher(a).theme())), "Restored theme");
      backHome(test, a);
      report.putString("native_theme_round_trip", "PASS");
      for (int i = 0; i < NativeLauncher.ROUTES.length; i++) {
        click(test, a, NativeLauncher.EN[i], NativeLauncher.IT[i]);
        final String path = NativeLauncher.ROUTES[i];
        await(() -> ready(test, a, path), "Route " + path);
        backHome(test, a);
      }
      report.putString("all_eight_routes_and_back", "PASS");
      if (!read(test, () -> web(a) != null))
        throw new AssertionError("Unexpected session teardown");
      report.putString("warm_session_preserved", "PASS");
      click(test, a, "Settings", "Impostazioni");
      await(() -> ready(test, a, "/settings/"), "Session fixture settings");
      String previous = js(test, a, "sessionStorage.getItem('mnml-view-position-v1')");
      String fixture = "[{\"route\":\"/fixture-only\",\"value\":{\"y\":37,\"anchors\":[]}}]";
      try {
        js(
            test,
            a,
            "sessionStorage.setItem('mnml-view-position-v1',"
                + org.json.JSONObject.quote(fixture)
                + ");true");
        backHome(test, a);
        // Home/settings cannot prepare an export. A Codes export is
        // cancelled by navigation and its token cannot be reused.
        String denied =
            read(
                test,
                () ->
                    ((NativeExport) field(a, "export"))
                        .begin("fixture.txt", "text/plain", 1, (Long) field(a, "webGeneration")));
        if (!denied.isEmpty()) throw new AssertionError("Launcher export was authorized");
        click(test, a, "Codes", "Codici");
        await(() -> ready(test, a, "/codes/"), "Export fixture Codes");
        String token =
            read(
                test,
                () ->
                    ((NativeExport) field(a, "export"))
                        .begin("fixture.txt", "text/plain", 1, (Long) field(a, "webGeneration")));
        if (token.isEmpty()) throw new AssertionError("Authorized export fixture unavailable");
        backHome(test, a);
        if (read(test, () -> ((NativeExport) field(a, "export")).append(token, "AA==")))
          throw new AssertionError("Stale export accepted");
        if (read(test, () -> ((NativeExport) field(a, "export")).busy()))
          throw new AssertionError("Preparation survived navigation");
        report.putString("export_route_generation", "PASS");
        // Scope keep-awake to this test window after all navigation
        // cleanup (which may clear the flag). Never alter device settings.
        read(
            test,
            () -> {
              a.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
              return true;
            });
        // Allow actual idle timeout, not a forced renderer kill.
        int retiredPid = 0;
        if (BuildConfig.RUNTIME_PILOT) {
          // An admitted socket simulates a still-running request.
          // No synthetic data or credentials are transferred.
          try (java.net.Socket held = new java.net.Socket("127.0.0.1", BuildConfig.RUNTIME_PORT)) {
            held.getOutputStream()
                .write(
                    ("GET / HTTP/1.0\r\nHost: 127.0.0.1:" + BuildConfig.RUNTIME_PORT + "\r\n")
                        .getBytes(java.nio.charset.StandardCharsets.US_ASCII));
            held.getOutputStream().flush();
            RuntimeClient lease = read(test, () -> runtimeLease(a));
            if (lease == null) throw new AssertionError("Missing runtime lease");
            retiredPid = lease.pidForTest();
            awaitLong(
                () ->
                    read(
                        test,
                        () -> {
                          if (!a.hasWindowFocus())
                            throw new AssertionError("Foreground lost during idle reclamation");
                          return web(a) == null;
                        }),
                "Idle WebView reclamation",
                36000);
            SystemClock.sleep(1200);
            if (read(test, () -> runtimeLease(a)) != lease || lease == null)
              throw new AssertionError("Runtime lease released with admitted request");
          }
          awaitLong(
              () -> read(test, () -> runtimeLease(a) == null),
              "Runtime lease released after request drain",
              8000);
          report.putString("active_http_drain_preserves_runtime_lease", "PASS");
          if (BuildConfig.RUNTIME_RETIRE) {
            awaitLong(
                () -> !RuntimeSchedulerSmoke.runtimePresent(test.getTargetContext()),
                "Idle backend process retirement",
                10000);
            report.putString("actual_idle_backend_retirement", "PASS");
          }
        } else
          awaitLong(
              () ->
                  read(
                      test,
                      () -> {
                        if (!a.hasWindowFocus())
                          throw new AssertionError("Foreground lost during idle reclamation");
                        return web(a) == null;
                      }),
              "Idle WebView reclamation",
              36000);
        report.putString("idle_webview_reclaimed", "PASS");
        String saved = read(test, () -> (String) field(a, "launcherSession"));
        if (!fixture.equals(new org.json.JSONObject(saved).optString("mnml-view-position-v1")))
          throw new AssertionError("Navigation snapshot missing fixture");
        report.putString("navigation_snapshot", "PASS");

        click(test, a, "Settings", "Impostazioni");
        await(() -> ready(test, a, "/settings/"), "WebView recreated");
        if (!fixture.equals(
            new org.json.JSONTokener(js(test, a, "sessionStorage.getItem('mnml-view-position-v1')"))
                .nextValue())) throw new AssertionError("Navigation session lost");
        report.putString("navigation_metadata_restored", "PASS");
        if (BuildConfig.RUNTIME_RETIRE) {
          RuntimeClient reopened = read(test, () -> runtimeLease(a));
          if (reopened == null || reopened.pidForTest() == retiredPid)
            throw new AssertionError("Retired backend did not restart");
          report.putString("navigation_after_retirement_new_runtime", "PASS");
        }
        // Confirm real Android Device data provider through the old
        // authenticated endpoint and ensure panel UI remains functional.
        backHome(test, a);
        click(test, a, "Device", "Device");
        await(() -> ready(test, a, "/device/"), "Device after reclaim");
        await(
            () ->
                "true"
                    .equals(js(test, a, "document.querySelector('#state').dataset.live==='true'")),
            "Native Device snapshot displayed");
        org.json.JSONObject nativeData =
            new org.json.JSONObject(AndroidSystem.deviceSnapshotJson());
        org.json.JSONObject storage = nativeData.getJSONObject("storage");
        if (storage.getLong("total") <= 0
            || storage.getLong("used") < 0
            || storage.getLong("free") < 0
            || storage.getLong("total") < storage.getLong("used") + storage.getLong("free"))
          throw new AssertionError("Native storage accounting");
        if (nativeData.getJSONObject("memory").getLong("total") <= 0
            || nativeData.getJSONObject("system").optString("model").isEmpty())
          throw new AssertionError("Native metric contract");
        report.putString("native_device_data_and_web_display", "PASS");
        if (BuildConfig.RUNTIME_PILOT) {
          if (!test.getTargetContext().getPackageName().endsWith(".runtimepilot"))
            throw new AssertionError("Not an isolated pilot");
          RuntimeClient before = read(test, () -> runtimeLease(a));
          WebView existing = read(test, () -> web(a));
          int pid = before.pidForTest();
          if (pid == android.os.Process.myPid())
            throw new AssertionError("Runtime is not separate");
          js(test, a, "window.__runtimeRecoveryFixture='retained';true");
          // Test only: kill the active synthetic backend, not the UI.
          android.os.Process.killProcess(pid);
          awaitLong(
              () ->
                  read(
                      test,
                      () ->
                          Boolean.TRUE.equals(field(a, "runtimeReady"))
                              && runtimeLease(a) != before),
              "Active backend reconnection",
              30000);
          RuntimeClient after = read(test, () -> runtimeLease(a));
          if (after.pidForTest() == pid || read(test, () -> web(a)) != existing)
            throw new AssertionError("Backend or WebView was not recovered in place");
          if (!"\"retained\"".equals(js(test, a, "window.__runtimeRecoveryFixture")))
            throw new AssertionError("Live document was reloaded");
          js(
              test,
              a,
              "window.__runtimeRecoveryStatus=0;fetch('/api/device/status',{cache:'no-store'}).then(r=>window.__runtimeRecoveryStatus=r.status).catch(()=>window.__runtimeRecoveryStatus=-1);true");
          await(
              () -> "200".equals(js(test, a, "window.__runtimeRecoveryStatus")),
              "Authenticated API after backend death");
          report.putString("active_backend_death_in_place_recovery", "PASS");
        }
      } finally {
        if (read(test, () -> web(a) != null)) {
          if ("null".equals(previous))
            js(test, a, "sessionStorage.removeItem('mnml-view-position-v1')");
          else if (previous.startsWith("\""))
            js(test, a, "sessionStorage.setItem('mnml-view-position-v1'," + previous + ")");
        }
      }
      if (!home(test, a)) backHome(test, a);

      test.finish(Activity.RESULT_OK, report);
    } catch (Throwable failure) {
      report.putString("failure", failure.toString());
      if (activity != null) {
        final MainActivity failed = activity;
        try {
          report.putString(
              "reclaim_diagnostics",
              read(
                  test,
                  () -> {
                    org.json.JSONObject state = new org.json.JSONObject();
                    for (String key :
                        new String[] {
                          "nativeHome",
                          "launcherPageReady",
                          "runtimeReady",
                          "runtimeLost",
                          "runtimeConnecting",
                          "backPending",
                          "rendererRecovering",
                          "resumed",
                          "sessionRestorePending"
                        }) state.put(key, field(failed, key));
                    state.put("focus", failed.hasWindowFocus());
                    state.put("webPresent", web(failed) != null);
                    state.put("exportBusy", ((NativeExport) field(failed, "export")).busy());
                    state.put("captureBusy", ((NativeCapture) field(failed, "capture")).busy());
                    HomeReclaimAttempt attempt = (HomeReclaimAttempt) field(failed, "homeSnapshot");
                    state.put("snapshotPending", attempt.pending());
                    state.put("snapshotRetry", attempt.retry());
                    return state.toString();
                  }));
        } catch (Throwable ignored) {
        }
      }
      // Best-effort restore if a test failed while changing theme.
      if (activity != null && oldTheme != null) {
        final MainActivity a = activity;
        final String old = oldTheme;
        try {
          if (read(test, () -> web(a) != null))
            js(
                test,
                a,
                "if(typeof PeaAppearance!=='undefined')PeaAppearance.select("
                    + org.json.JSONObject.quote(old)
                    + ")");
        } catch (Throwable ignored) {
        }
      }
      test.finish(Activity.RESULT_CANCELED, report);
    }
  }

  private static void snapshotFixtures() throws Exception {
    String valid =
        new org.json.JSONObject()
            .put("mnml-view-position-v1", "[]")
            .put("notes-return", "/planner/")
            .toString();
    if (!new org.json.JSONObject(LauncherSessionSnapshot.decode(org.json.JSONObject.quote(valid)))
        .optString("notes-return")
        .equals("/planner/")) throw new AssertionError("Navigation snapshot codec");
    for (String invalid :
        new String[] {
          null,
          "null",
          "[]",
          org.json.JSONObject.quote("{\"secret\":\"fixture\"}"),
          org.json.JSONObject.quote("{\"notes-return\":12}"),
          org.json.JSONObject.quote(
              new org.json.JSONObject()
                  .put("notes-return", new String(new char[512 * 1024]).replace('\0', 'x'))
                  .toString())
        }) {
      boolean rejected = false;
      try {
        LauncherSessionSnapshot.decode(invalid);
      } catch (Exception expected) {
        rejected = true;
      }
      if (!rejected) throw new AssertionError("Invalid snapshot accepted");
    }
  }

  private static void schedulerFixtures(Instrumentation t) throws Exception {
    File dir =
        new File(
            t.getTargetContext().getCacheDir(),
            "launcher-scheduler-fixture-" + SystemClock.elapsedRealtime());
    if (!dir.mkdir()) throw new AssertionError("Fixture directory");
    File notes = new File(dir, "notes.sqlite3"), rss = new File(dir, "rss.sqlite3");
    try {
      long now = 1700000000L;
      if (NativeSchedule.plan(dir, true, now).requiresRuntime)
        throw new AssertionError("Empty storage should not start runtime");
      try (SQLiteDatabase db = SQLiteDatabase.openOrCreateDatabase(notes, null)) {
        db.setVersion(ScheduleContract.NOTES_SCHEMA);
        db.execSQL(
            "CREATE TABLE note_reminder_state(note_id TEXT,block_id TEXT,next_due INTEGER,snooze"
                + " INTEGER,retry_at INTEGER,last_sent INTEGER)");
        db.execSQL("CREATE TABLE note_reminder_posted(note_id TEXT,block_id TEXT)");
        db.execSQL("INSERT INTO note_reminder_state VALUES('fixture','block',NULL,NULL,0,NULL)");
      }
      try (SQLiteDatabase db = SQLiteDatabase.openOrCreateDatabase(rss, null)) {
        db.execSQL("CREATE TABLE reader_preferences(key TEXT,value INTEGER)");
        db.execSQL("CREATE TABLE reader_alerts(sent INTEGER)");
        db.execSQL("INSERT INTO reader_preferences VALUES('background',0)");
      }
      NativeSchedule.Plan p = NativeSchedule.plan(dir, true, now);
      if (p.requiresRuntime || p.reminder != 0 || p.background != 0)
        throw new AssertionError("Inactive metadata starts runtime");
      try (SQLiteDatabase db = SQLiteDatabase.openOrCreateDatabase(notes, null)) {
        db.execSQL(
            "UPDATE note_reminder_state SET next_due=?,retry_at=?",
            new Object[] {now + 60, now + 120});
      }
      try (SQLiteDatabase db = SQLiteDatabase.openOrCreateDatabase(rss, null)) {
        db.execSQL("UPDATE reader_preferences SET value=60");
        db.execSQL("INSERT INTO reader_preferences VALUES('wifi_only',1),('charging_only',1)");
      }
      p = NativeSchedule.plan(dir, true, now);
      if (p.requiresRuntime
          || p.reminder != now + 120
          || p.background != 60
          || !p.wifi
          || !p.charging) throw new AssertionError("Future schedule must stay native");
      try (SQLiteDatabase db = SQLiteDatabase.openOrCreateDatabase(notes, null)) {
        db.execSQL("UPDATE note_reminder_state SET next_due=?,retry_at=0", new Object[] {now - 1});
      }
      if (!NativeSchedule.plan(dir, true, now).requiresRuntime)
        throw new AssertionError("Due reminder missed");
      if (NativeSchedule.plan(dir, false, now).requiresRuntime
          || NativeSchedule.plan(dir, false, now).reminder != 0)
        throw new AssertionError("Permission-disabled reminders should not start runtime");
      try (SQLiteDatabase db = SQLiteDatabase.openOrCreateDatabase(notes, null)) {
        db.execSQL("UPDATE note_reminder_state SET next_due=NULL");
        db.execSQL("INSERT INTO note_reminder_posted VALUES('fixture','block')");
      }
      if (!NativeSchedule.plan(dir, true, now).requiresRuntime)
        throw new AssertionError("Stale reminder notification missed");
      try (SQLiteDatabase db = SQLiteDatabase.openOrCreateDatabase(notes, null)) {
        db.execSQL("DELETE FROM note_reminder_posted");
      }
      try (SQLiteDatabase db = SQLiteDatabase.openOrCreateDatabase(rss, null)) {
        db.execSQL("INSERT INTO reader_alerts VALUES(0)");
      }
      if (!NativeSchedule.plan(dir, true, now).requiresRuntime)
        throw new AssertionError("Unsent RSS alert missed");
      try (SQLiteDatabase db = SQLiteDatabase.openOrCreateDatabase(rss, null)) {
        db.execSQL("DELETE FROM reader_alerts");
        db.execSQL("DROP TABLE reader_alerts");
      }
      if (!NativeSchedule.plan(dir, true, now).requiresRuntime)
        throw new AssertionError("Unknown schema must fall back to existing scheduler");
    } finally {
      SQLiteDatabase.deleteDatabase(notes);
      SQLiteDatabase.deleteDatabase(rss);
      dir.delete();
    }
  }

  static Object field(MainActivity a, String name) {
    try {
      Field f = MainActivity.class.getDeclaredField(name);
      f.setAccessible(true);
      return f.get(a);
    } catch (Exception e) {
      throw new AssertionError(e);
    }
  }

  static WebView web(MainActivity a) {
    return (WebView) field(a, "web");
  }

  static RuntimeClient runtimeLease(MainActivity a) {
    return ((RuntimeLeaseController) field(a, "runtime")).current();
  }

  private static NativeLauncher launcher(MainActivity a) {
    return (NativeLauncher) field(a, "nativeLauncher");
  }

  static <T> T read(Instrumentation t, java.util.concurrent.Callable<T> fn) {
    AtomicReference<T> out = new AtomicReference<>();
    AtomicReference<Throwable> error = new AtomicReference<>();
    t.runOnMainSync(
        () -> {
          try {
            out.set(fn.call());
          } catch (Throwable e) {
            error.set(e);
          }
        });
    if (error.get() != null) throw new AssertionError(error.get());
    return out.get();
  }

  static boolean home(Instrumentation t, MainActivity a) {
    return read(t, () -> Boolean.TRUE.equals(field(a, "nativeHome")));
  }

  static boolean ready(Instrumentation t, MainActivity a, String path) {
    if (!read(
        t,
        () ->
            web(a) != null
                && web(a).getVisibility() == View.VISIBLE
                && (MainActivity.ORIGIN + path).equals(web(a).getUrl()))) return false;
    return "true"
        .equals(js(t, a, "document.readyState==='complete'&&!!document.querySelector('main')"));
  }

  static String js(Instrumentation t, MainActivity a, String code) {
    AtomicReference<String> out = new AtomicReference<>();
    CountDownLatch done = new CountDownLatch(1);
    t.runOnMainSync(
        () -> {
          WebView w = web(a);
          if (w == null) {
            done.countDown();
            return;
          }
          w.evaluateJavascript(
              code,
              v -> {
                out.set(v);
                done.countDown();
              });
        });
    try {
      if (!done.await(3, TimeUnit.SECONDS)) return "";
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return "";
    }
    return out.get() == null ? "" : out.get();
  }

  static void backHome(Instrumentation t, MainActivity a) {
    t.runOnMainSync(() -> a.onBackPressed());
    await(() -> home(t, a), "Native home via Back");
  }

  private static void reclaim(MainActivity a) throws Exception {
    java.lang.reflect.Method method = MainActivity.class.getDeclaredMethod("reclaimHome");
    method.setAccessible(true);
    method.invoke(a);
  }

  private static void await(BooleanSupplier condition, String label) {
    awaitLong(condition, label, 20000);
  }

  static void awaitLong(BooleanSupplier condition, String label, long timeout) {
    long end = SystemClock.elapsedRealtime() + timeout;
    while (SystemClock.elapsedRealtime() < end) {
      if (condition.getAsBoolean()) return;
      SystemClock.sleep(120);
    }
    throw new AssertionError(label);
  }

  private static View find(View v, String en, String it) {
    CharSequence desc = v.getContentDescription();
    if (v.isClickable() && desc != null && (en.contentEquals(desc) || it.contentEquals(desc)))
      return v;
    if (v instanceof ViewGroup) {
      ViewGroup g = (ViewGroup) v;
      for (int i = 0; i < g.getChildCount(); i++) {
        View n = find(g.getChildAt(i), en, it);
        if (n != null) return n;
      }
    }
    return null;
  }

  private static View findPrefix(View v, String en, String it) {
    CharSequence desc = v.getContentDescription();
    if (v.isClickable()
        && desc != null
        && (desc.toString().startsWith(en) || desc.toString().startsWith(it))) return v;
    if (v instanceof ViewGroup) {
      ViewGroup g = (ViewGroup) v;
      for (int i = 0; i < g.getChildCount(); i++) {
        View n = findPrefix(g.getChildAt(i), en, it);
        if (n != null) return n;
      }
    }
    return null;
  }

  static void click(Instrumentation t, MainActivity a, String en, String it) {
    if (!read(
        t,
        () -> {
          View v = find(a.getWindow().getDecorView(), en, it);
          return v != null && v.performClick();
        })) throw new AssertionError("Native action " + en);
  }
}
