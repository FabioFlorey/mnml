package local.pea.preview;

import static local.pea.preview.NativeLauncherSmoke.*;

import android.app.*;
import android.content.Intent;
import android.database.sqlite.SQLiteDatabase;
import android.os.*;
import android.webkit.WebView;
import android.webkit.WebViewRenderProcess;
import java.io.File;
import java.util.concurrent.atomic.AtomicReference;
import org.json.*;

/** Physical WebView draft recovery, isolated pilot and synthetic note only. */
final class NotesRecoverySmoke {
  private static boolean yes(Instrumentation t, MainActivity a, String expression) {
    return "true".equals(js(t, a, expression));
  }

  private static void insert(Instrumentation t, MainActivity a, String text) {
    if (!yes(
        t,
        a,
        "(()=>{const e=document.querySelector('#blocks"
            + " [contenteditable]');e.focus();document.execCommand('insertText',false,"
            + JSONObject.quote(text)
            + ");return true;})()")) throw new AssertionError("Editor insertion failed");
  }

  static void run(Instrumentation test) {
    Bundle report = new Bundle();
    if (!BuildConfig.RUNTIME_RETIRE
        || !test.getTargetContext().getPackageName().endsWith(".runtimepilot")) {
      report.putString("failure", "Not isolated retirement pilot");
      test.finish(Activity.RESULT_CANCELED, report);
      return;
    }
    Application app = (Application) test.getTargetContext().getApplicationContext();
    AtomicReference<MainActivity> current = new AtomicReference<>();
    Application.ActivityLifecycleCallbacks observer =
        new Application.ActivityLifecycleCallbacks() {
          public void onActivityCreated(Activity a, Bundle b) {}

          public void onActivityStarted(Activity a) {}

          public void onActivityResumed(Activity a) {
            if (a instanceof MainActivity) current.set((MainActivity) a);
          }

          public void onActivityPaused(Activity a) {}

          public void onActivityStopped(Activity a) {}

          public void onActivitySaveInstanceState(Activity a, Bundle b) {}

          public void onActivityDestroyed(Activity a) {}
        };
    try {
      test.runOnMainSync(() -> app.registerActivityLifecycleCallbacks(observer));
      Intent intent =
          new Intent(Intent.ACTION_MAIN)
              .setClassName(app.getPackageName(), "local.pea.preview.MainActivity")
              .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
      MainActivity a = (MainActivity) test.startActivitySync(intent);
      awaitLong(
          () -> read(test, () -> Boolean.TRUE.equals(field(a, "nativeHome"))),
          "Initial launcher",
          20000);
      click(test, a, "Planner", "Planner");
      awaitLong(() -> ready(test, a, "/planner/"), "Notes list", 20000);
      js(test, a, "document.querySelector('#new-note').click();true");
      awaitLong(
          () -> yes(test, a, "!!document.querySelector('.planner-new-grid [data-action=Note]')"),
          "New record selector",
          10000);
      js(test, a, "document.querySelector('.planner-new-grid [data-action=Note]').click();true");
      awaitLong(
          () ->
              yes(
                  test,
                  a,
                  "typeof ready!=='undefined'&&ready&&document.body.dataset.view==='edit'"),
          "New editor",
          20000);
      WebView existing = read(test, () -> web(a));
      RuntimeClient old = read(test, () -> runtimeLease(a));
      int pid = old.pidForTest();
      String id = (String) new JSONTokener(js(test, a, "note.id")).nextValue();
      String first = "Physical backend recovery fixture";
      insert(test, a, first);
      js(test, a, "document.querySelector('#save-note').click();true");
      awaitLong(
          () -> yes(test, a, "note.revision===1&&!dirty&&!saving"), "Initial explicit save", 20000);
      String extra = " retry content";
      String fixture = first + extra;
      js(
          test,
          a,
          "window.__fixture='retained';window.__saveSent=false;window.__originalFetch=window.fetch;window.fetch=(url,opt)=>{if(String(url).endsWith('/api/planner/save'))window.__saveSent=true;return"
              + " window.__originalFetch(url,opt)};true");
      File dbPath = new File(app.getFilesDir(), "pea-data/notes.sqlite3");
      // Hold the database writer while an explicit save is admitted.
      // Kill the isolated backend, not the live WebView.
      try (SQLiteDatabase db =
          SQLiteDatabase.openDatabase(
              dbPath.getPath(),
              null,
              SQLiteDatabase.OPEN_READWRITE
                  | SQLiteDatabase.NO_LOCALIZED_COLLATORS
                  | SQLiteDatabase.ENABLE_WRITE_AHEAD_LOGGING)) {
        db.beginTransactionNonExclusive();
        try {
          insert(test, a, extra);
          js(test, a, "document.querySelector('#save-note').click();true");
          awaitLong(
              () -> yes(test, a, "saving!==null&&window.__saveSent&&note.revision===1"),
              "Admitted explicit save",
              8000);
          android.os.Process.killProcess(pid);
        } finally {
          db.endTransaction();
        }
      }
      awaitLong(
          () ->
              read(
                  test,
                  () -> Boolean.TRUE.equals(field(a, "runtimeReady")) && runtimeLease(a) != old),
          "Backend reconnect",
          30000);
      awaitLong(
          () -> yes(test, a, "dirty&&!saving&&note.revision===1"),
          "Failed save retained live editor",
          15000);
      RuntimeClient replacement = read(test, () -> runtimeLease(a));
      if (replacement.pidForTest() == pid
          || read(test, () -> web(a)) != existing
          || !JSONObject.quote("retained").equals(js(test, a, "window.__fixture")))
        throw new AssertionError("Live document replaced");
      if (!JSONObject.quote(fixture).equals(js(test, a, "plainBlocks(NoteBlocks.blocks())")))
        throw new AssertionError("Failed save lost live text");
      js(
          test,
          a,
          "document.querySelector('.app-question[open] button[type=submit]')?.click();true");
      awaitLong(
          () -> yes(test, a, "!document.querySelector('.app-question[open]')"),
          "Save error dismissed",
          5000);
      js(test, a, "document.querySelector('#save-note').click();true");
      awaitLong(
          () -> yes(test, a, "note.revision===2&&!dirty&&!saving"),
          "Explicit retry after reconnect",
          20000);
      js(
          test,
          a,
          "window.__verified=false;api('get',{id:note.id}).then(async"
              + " n=>window.__verified=plainBlocks(n.blocks)==="
              + JSONObject.quote(fixture)
              + "&&!(await NotesLocal.all('drafts')).some(x=>x.payload.id===note.id));true");
      awaitLong(
          () -> yes(test, a, "window.__verified"), "Committed text and no recovery archive", 10000);
      report.putString("physical_webview_backend_death_live_editor", "PASS");

      // A renderer-only death must not automatically commit unsaved text.
      // No automatic draft archive is part of the current Notes contract.
      insert(test, a, " renderer recovery");
      awaitLong(
          () -> yes(test, a, "dirty&&!saving&&note.revision===2"), "Uncommitted live editor", 5000);
      String expected = fixture;
      test.runOnMainSync(
          () -> {
            WebViewRenderProcess renderer = web(a).getWebViewRenderProcess();
            if (renderer == null || !renderer.terminate())
              throw new AssertionError("Renderer termination unavailable");
          });
      awaitLong(
          () -> {
            MainActivity next = current.get();
            return next != null && next != a && ready(test, next, "/planner/");
          },
          "Renderer recreation at safe collection",
          35000);
      MainActivity restored = current.get();
      awaitLong(() -> yes(test, restored, "listInitialized"), "Saved collection", 15000);
      if (yes(test, restored, "!!document.querySelector('#recovery')"))
        throw new AssertionError("Unexpected recovery archive");
      js(
          test,
          restored,
          "location.assign(" + JSONObject.quote("/planner/edit/?id=" + id) + ");true");
      awaitLong(
          () ->
              ready(test, restored, "/planner/edit/?id=" + id)
                  && yes(
                      test,
                      restored,
                      "typeof ready!=='undefined'&&ready&&note.revision===2&&!dirty&&!saving"),
          "Reopen last explicitly committed note",
          20000);
      if (!JSONObject.quote(id).equals(js(test, restored, "note.id"))
          || !JSONObject.quote(expected)
              .equals(js(test, restored, "plainBlocks(NoteBlocks.blocks())")))
        throw new AssertionError("Restored editor content mismatch");
      js(
          test,
          restored,
          "window.__verified=false;api('get',{id:note.id}).then(async"
              + " n=>window.__verified=plainBlocks(n.blocks)==="
              + JSONObject.quote(expected)
              + "&&!(await NotesLocal.all('drafts')).some(x=>x.payload.id===note.id));true");
      awaitLong(
          () -> yes(test, restored, "window.__verified"),
          "Renderer recovery retains explicit save only",
          10000);
      report.putString("physical_webview_renderer_death_committed_only", "PASS");
      report.putString(
          "foreground_python_not_started", String.valueOf(!com.chaquo.python.Python.isStarted()));
      test.finish(Activity.RESULT_OK, report);
    } catch (Throwable failure) {
      report.putString("failure", failure.toString());
      test.finish(Activity.RESULT_CANCELED, report);
    } finally {
      test.runOnMainSync(() -> app.unregisterActivityLifecycleCallbacks(observer));
    }
  }
}
