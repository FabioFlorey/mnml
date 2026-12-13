package local.pea.preview;

import android.app.AlertDialog;
import android.hardware.fingerprint.FingerprintManager;
import android.os.CancellationSignal;
import android.os.Handler;
import android.os.Looper;
import android.view.View;
import android.webkit.WebView;
import android.widget.Toast;
import java.util.LinkedHashSet;
import org.json.JSONArray;

/** Own foreground-only Planner approvals. JavaScript can request a prompt but cannot grant access. */
@SuppressWarnings("deprecation") // BiometricPrompt also accepts face on multi-modal phones.
final class PlannerFingerprint {
  private final MainActivity owner;
  private final Handler ui = new Handler(Looper.getMainLooper());
  private final LinkedHashSet<String> grants = new LinkedHashSet<>();
  private String noteGrant;
  private boolean openingNote;
  private CancellationSignal signal;
  private AlertDialog dialog;
  private boolean covered, replacing, busy;
  private long generation;

  /** Bind the gate to one activity, without retaining its WebView across renderer changes. */
  PlannerFingerprint(MainActivity owner) {
    this.owner = owner;
  }

  /** Keep screen capture blocked until the last sensitive frame has been replaced. */
  boolean secure() {
    return !grants.isEmpty() || covered || replacing;
  }

  /** Reject interaction with an editor whose authentication was suspended. */
  boolean suspended() {
    return covered;
  }

  /** Hide pixels, accessibility descendants and input while preserving uncommitted edits. */
  private void conceal(WebView web, boolean hide) {
    if (web == null) return;
    web.setAlpha(hide ? 0f : 1f);
    web.setImportantForAccessibility(hide ? View.IMPORTANT_FOR_ACCESSIBILITY_NO_HIDE_DESCENDANTS
                                         : View.IMPORTANT_FOR_ACCESSIBILITY_AUTO);
    if (hide) web.clearFocus();
  }

  /** Drop the one editor capability while retaining independent folder and project grants. */
  private void revokeNote() {
    if (noteGrant != null) grants.remove(noteGrant);
    noteGrant = null;
  }

  /** Notify only the waiting editor. Server authorization remains exclusively native. */
  private void completeNote(WebView web, boolean approved) {
    if (!openingNote) return;
    openingNote = false;
    if (web != null) web.evaluateJavascript("window.mnmlNoteApproval?.(" + approved + ")", null);
  }

  /** Invalidate pending scans and their deadlines before a route or lifecycle change. */
  private void cancel() {
    CancellationSignal old = signal;
    signal = null;
    if (old != null) old.cancel();
    if (dialog != null) dialog.dismiss();
    dialog = null;
  }

  /** Revoke backend access synchronously, including while a file picker is foreground. */
  void pause(WebView web) {
    generation++;
    completeNote(web, false);
    cancel();
    AndroidSystem.plannerAccess = "[]";
    if (!grants.isEmpty()) {
      covered = true;
      conceal(web, true);
    }
  }

  /** Require another fingerprint to restore the previous foreground session. */
  void resume(WebView web) {
    if (covered && web != null && dialog == null && !owner.isFinishing()) {
      prompt(web, "resume", "", "");
    }
  }

  /** Discard all capabilities on exit, renderer loss or activity teardown. */
  void leave(WebView web) {
    generation++;
    cancel();
    AndroidSystem.plannerAccess = "[]";
    openingNote = false;
    revokeNote();
    grants.clear();
    covered = false;
    replacing = false;
    conceal(web, false);
  }

  /** A navigation aborts an unfinished scan, never granting access to the next page. */
  void navigating(WebView web, boolean planner) {
    if (!planner) {
      boolean shield = secure();
      leave(web);
      if (shield) {
        replacing = true;
        conceal(web, true);
      }
      return;
    }
    generation++;
    openingNote = false;
    cancel();
    if (noteGrant != null) {
      revokeNote();
      AndroidSystem.plannerAccess = covered ? "[]" : new JSONArray(grants).toString();
      if (grants.isEmpty()) covered = false;
      replacing = true;
      conceal(web, true);
    }
  }

  /** Reveal a fresh, server-filtered document after explicit relocking or a policy change. */
  void committed(WebView web) {
    if (replacing) {
      replacing = false;
      if (!covered) conceal(web, false);
      owner.updateCapturePolicy();
    }
  }

  /** Admit a note request only from the editor showing that exact saved identifier. */
  void request(WebView web, String op, String kind, String id) {
    // A linked editor may finish its first read before the first painted frame.
    boolean reading = "note".equals(kind) && "unlock".equals(op);
    if (busy || covered || (replacing && !reading) || dialog != null || BuildConfig.RUNTIME_PILOT) {
      if (reading && !openingNote) web.evaluateJavascript("window.mnmlNoteApproval?.(false)", null);
      return;
    }
    if ("lock".equals(op)) {
      replace(web);
      return;
    }
    if (!("protect".equals(op) || "remove".equals(op) || "unlock".equals(op))
        || kind == null || !kind.matches("folder|note|task|project")
        || id == null || !id.matches("[0-9a-f-]{36}")) return;
    if ("note".equals(kind)) {
      android.net.Uri page = android.net.Uri.parse(web.getUrl());
      if (!"/planner/edit/".equals(page.getPath()) || !id.equals(page.getQueryParameter("id"))) return;
      openingNote = "unlock".equals(op);
    }
    prompt(web, op, kind, id);
  }

  /** Remove every grant before the replacement document can request its first data. */
  void replace(WebView web) {
    AndroidSystem.plannerAccess = "[]";
    openingNote = false;
    revokeNote();
    grants.clear();
    covered = false;
    replacing = true;
    owner.updateCapturePolicy();
    conceal(web, true);
    if (web.getUrl() != null && "/planner/edit/".equals(android.net.Uri.parse(web.getUrl()).getPath()))
      web.loadUrl(MainActivity.ORIGIN + "/planner/");
    else web.reload();
  }

  /** Show a native, purpose-specific confirmation using only the dedicated fingerprint reader. */
  private void prompt(WebView web, String op, String kind, String id) {
    boolean restore = "resume".equals(op);
    String title = "protect".equals(op) ? owner.local("Protect with fingerprint", "Proteggi con impronta")
        : "remove".equals(op) ? owner.local("Remove fingerprint protection", "Rimuovi protezione con impronta")
        : owner.local("Unlock with fingerprint", "Sblocca con impronta");
    String message = owner.local("Touch the fingerprint sensor.", "Tocca il sensore di impronte.");
    if (restore) {
      message += owner.local(" Closing the app discards unsaved changes.",
          " Chiudendo l’app perderai le modifiche non salvate.");
    }
    if ("protect".equals(op)) {
      if ("note".equals(kind))
        message += owner.local(" The saved title stays visible.", " Il titolo salvato resta visibile.");
      if ("folder".equals(kind))
        message += owner.local(" Each note requires its own fingerprint check.",
            " Ogni nota richiede una verifica separata.");
      if ("project".equals(kind))
        message += owner.local(" Includes all linked tasks and subprojects.",
            " Include tutte le attività e i sottoprogetti collegati.");
      message += owner.local(" Any enrolled fingerprint can open this item. No PIN recovery. Planner backups will be blocked.",
          " Ogni impronta registrata può aprire questo elemento. Nessun recupero con PIN. I backup di Planner saranno bloccati.");
    }
    if ("remove".equals(op)) {
      message += owner.local(" This item may become visible on a paired laptop.",
          " Questo elemento potrebbe diventare visibile sul laptop associato.");
    }
    dialog = owner.dialogBuilder().setTitle(title).setMessage(message)
        .setCancelable(!restore)
        .setOnCancelListener(/** Return to the previous route on dismissal. */ d -> { cancel(); completeNote(web, false); })
        .setNegativeButton(restore ? owner.local("Close app", "Chiudi app") : owner.local("Cancel", "Annulla"),
            (d, which) -> {
              cancel();
              completeNote(web, false);
              if (restore) owner.finish();
            })
        .setPositiveButton(owner.local("Retry", "Riprova"), null).create();
    owner.showThemed(dialog);
    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> scan(web, op, kind, id));
    scan(web, op, kind, id);
  }

  /** Tie callbacks and timeout to one live CancellationSignal, rejecting late results. */
  private void scan(WebView web, String op, String kind, String id) {
    if (signal != null || dialog == null) return;
    CancellationSignal attempt = new CancellationSignal();
    signal = attempt;
    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(false);
    try {
      FingerprintManager reader = owner.getSystemService(FingerprintManager.class);
      if (reader == null || !reader.isHardwareDetected() || !reader.hasEnrolledFingerprints()) {
        failed(attempt);
        return;
      }
      reader.authenticate(null, attempt, 0, new FingerprintManager.AuthenticationCallback() {
        /** Consume this result once, only while the matching prompt is still visible. */
        @Override public void onAuthenticationSucceeded(FingerprintManager.AuthenticationResult result) {
          if (signal != attempt || dialog == null || !dialog.isShowing() || result == null) return;
          cancel();
          if ("resume".equals(op)) {
            covered = false;
            AndroidSystem.plannerAccess = new JSONArray(grants).toString();
            conceal(web, false);
          } else apply(web, op, kind, id);
        }

        /** Permit another finger placement without granting access or extending the timeout. */
        @Override public void onAuthenticationFailed() {
          if (signal == attempt) dialog.setMessage(owner.local("Try again", "Riprova"));
        }

        /** Stay closed on sensor errors, cancellation and OS lockout. */
        @Override public void onAuthenticationError(int code, CharSequence message) {
          failed(attempt);
        }
      }, ui);
      ui.postDelayed(() -> failed(attempt), 30000);
    } catch (RuntimeException error) {
      failed(attempt);
    }
  }

  /** Leave a retry and safe exit available even if all fingerprints were removed. */
  private void failed(CancellationSignal attempt) {
    if (signal != attempt) return;
    signal = null;
    attempt.cancel();
    dialog.setMessage(owner.local("Fingerprint unavailable. Check your enrolled fingerprints and retry.",
        "Impronta non disponibile. Controlla le impronte registrate e riprova."));
    dialog.getButton(AlertDialog.BUTTON_POSITIVE).setEnabled(true);
  }

  /** Perform storage work off the UI thread, publishing only current foreground grants. */
  private void apply(WebView web, String op, String kind, String id) {
    final long ticket = generation;
    busy = true;
    new Thread(() -> {
      try {
        String grant = EmbeddedRuntime.prepare(owner).callAttr("fingerprint_action", op, kind, id).toString();
        ui.post(() -> {
          busy = false;
          if (owner.isDestroyed() || owner.isFinishing()) return;
          if ("unlock".equals(op)) {
            if (generation != ticket) return;
            if (!grant.matches("[0-9a-f]{32}")) {
              completeNote(web, false);
              return;
            }
            if ("note".equals(kind)) {
              if (!openingNote) return;
              revokeNote();
              noteGrant = grant;
            }
            grants.add(grant);
            owner.updateCapturePolicy();
            AndroidSystem.plannerAccess = new JSONArray(grants).toString();
            if ("note".equals(kind)) completeNote(web, true);
            else web.reload();
          } else owner.refreshPlannerProtection(web);
        });
      } catch (RuntimeException error) {
        ui.post(() -> {
          busy = false;
          if (generation == ticket) completeNote(web, false);
          if (generation == ticket)
            Toast.makeText(owner, owner.local("Check protected items and retry",
                "Controlla gli elementi protetti e riprova"), Toast.LENGTH_LONG).show();
        });
      }
    }, "planner-fingerprint").start();
  }
}
