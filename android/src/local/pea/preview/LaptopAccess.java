package local.pea.preview;

import android.app.AlertDialog;
import android.hardware.fingerprint.FingerprintManager;
import android.os.*;
import android.widget.*;
import org.json.JSONObject;

/** Native-only approval, bound to the exact pending browser challenge. */
@SuppressWarnings("deprecation")
final class LaptopAccess {
  private final MainActivity owner;
  private final Handler ui = new Handler(Looper.getMainLooper());
  private AlertDialog dialog;
  private TextView details;
  private EditText code;
  private String displayedBinding = "";
  private ImageButton generate, export, start, approve, disconnect;
  private CancellationSignal auth;
  private boolean busy;
  private JSONObject state = new JSONObject();

  LaptopAccess(MainActivity owner) {
    this.owner = owner;
  }

  private boolean supported() {
    FingerprintManager f = owner.getSystemService(FingerprintManager.class);
    return f != null && f.isHardwareDetected() && f.hasEnrolledFingerprints();
  }

  void show() {
    if (dialog != null && dialog.isShowing()) return;
    LinearLayout body = new LinearLayout(owner);
    body.setOrientation(LinearLayout.VERTICAL);
    int p = (int) (16 * owner.getResources().getDisplayMetrics().density);
    body.setPadding(p, p, p, p);
    details = new TextView(owner);
    details.setTextIsSelectable(true);
    body.addView(details);
    LinearLayout setup = new LinearLayout(owner);
    setup.setOrientation(LinearLayout.HORIZONTAL);
    body.addView(setup);
    generate =
        button(
            setup,
            R.drawable.launcher_gear,
            "Set up HTTPS",
            () -> {
              if (state.optBoolean("configured"))
                owner
                    .dialogBuilder()
                    .setTitle("Replace certificate?")
                    .setMessage("Trust the new certificate on your laptop and remove the old one.")
                    .setNegativeButton("Cancel", null)
                    .setPositiveButton(
                        "Replace", (d, n) -> run(() -> LaptopSession.provision(owner)))
                    .show();
              else run(() -> LaptopSession.provision(owner));
            });
    export =
        button(
            setup,
            R.drawable.launcher_file_export,
            "Export public certificate",
            () ->
                run(
                    () -> {
                      byte[] data = LaptopSession.publicCertificate(owner);
                      ui.post(() -> owner.exportLaptopCertificate(data));
                    }));
    start =
        button(
            setup,
            R.drawable.launcher_link,
            "Connect laptop",
            () -> {
              try {
                if (!supported()) throw new IllegalStateException("Fingerprint unavailable");
                LaptopSession.start(owner);
                refresh();
              } catch (Exception e) {
                Toast.makeText(owner, e.getMessage(), Toast.LENGTH_LONG).show();
              }
            });
    code = new EditText(owner);
    code.setSingleLine(true);
    code.setInputType(android.text.InputType.TYPE_CLASS_NUMBER);
    code.setFilters(new android.text.InputFilter[] {new android.text.InputFilter.LengthFilter(2)});
    code.setHint("2-digit code");
    code.setContentDescription("Code shown on laptop");
    body.addView(code);
    LinearLayout actions = new LinearLayout(owner);
    actions.setOrientation(LinearLayout.HORIZONTAL);
    body.addView(actions);
    approve = button(actions, R.drawable.launcher_check, "Verify fingerprint", this::authenticate);
    code.addTextChangedListener(
        new android.text.TextWatcher() {
          public void beforeTextChanged(CharSequence s, int start, int count, int after) {}

          public void onTextChanged(CharSequence s, int start, int before, int count) {
            render();
          }

          public void afterTextChanged(android.text.Editable s) {}
        });
    disconnect =
        button(
            actions,
            R.drawable.launcher_stop,
            "Disconnect",
            () -> {
              cancelAuthentication();
              LaptopSession.disconnect(owner);
              refresh();
            });
    button(
        actions,
        R.drawable.launcher_xmark,
        "Close",
        () -> {
          if (dialog != null) dialog.dismiss();
        });
    ScrollView scroll = new ScrollView(owner);
    scroll.addView(body);
    dialog =
        owner
            .dialogBuilder()
            .setTitle(owner.local("Laptop access", "Accesso laptop"))
            .setView(scroll)
            .create();
    dialog.setOnDismissListener(
        d -> {
          cancelAuthentication();
          ui.removeCallbacks(poll);
          dialog = null;
        });
    owner.showThemed(dialog);
    code.setBackgroundTintList(
        android.content.res.ColorStateList.valueOf(owner.dialogForegroundColor()));
    displayedBinding = "";
    render();
    refresh();
  }

  private ImageButton button(LinearLayout row, int icon, String title, Runnable fn) {
    ImageButton b = new ImageButton(owner);
    float density = owner.getResources().getDisplayMetrics().density;
    int target = Math.round(44 * density), padding = Math.round((44 - 17) * density / 2);
    b.setImageResource(icon);
    b.setColorFilter(owner.dialogForegroundColor());
    b.setScaleType(ImageView.ScaleType.FIT_CENTER);
    b.setPadding(padding, padding, padding, padding);
    b.setContentDescription(title);
    b.setBackground(
        new android.graphics.drawable.RippleDrawable(
            android.content.res.ColorStateList.valueOf(0x227f7f7f),
            null,
            new android.graphics.drawable.ColorDrawable(android.graphics.Color.WHITE)));
    b.setOnClickListener(v -> fn.run());
    b.setOnLongClickListener(
        v -> {
          Toast.makeText(owner, b.getContentDescription(), Toast.LENGTH_SHORT).show();
          return true;
        });
    row.addView(b, new LinearLayout.LayoutParams(target, target));
    return b;
  }

  private interface Operation {
    void run() throws Exception;
  }

  private void run(Operation op) {
    if (busy) return;
    busy = true;
    render();
    LaptopSession.worker.execute(
        () -> {
          String error = "";
          try {
            op.run();
          } catch (Exception e) {
            error = e.getMessage() == null ? "Operation failed" : e.getMessage();
          }
          final String result = error;
          ui.post(
              () -> {
                busy = false;
                if (!result.isEmpty() && dialog != null)
                  Toast.makeText(owner, result, Toast.LENGTH_LONG).show();
                refresh();
              });
        });
  }

  private final Runnable poll = this::refresh;

  private void refresh() {
    ui.removeCallbacks(poll);
    if (dialog == null || !dialog.isShowing()) return;
    LaptopSession.worker.execute(
        () -> {
          JSONObject s = LaptopSession.status(owner);
          ui.post(
              () -> {
                if (dialog == null) return;
                state = s;
                render();
                ui.removeCallbacks(poll);
                ui.postDelayed(poll, 1000);
              });
        });
  }

  private void render() {
    if (dialog == null) return;
    String phase = state.optString("state", "off");
    boolean active = !phase.equals("off") || state.optBoolean("starting");
    boolean configured = state.optBoolean("configured"),
        wifi = state.optBoolean("wifi"),
        pending = phase.equals("pending");
    String binding = pending ? state.optString("binding") : "";
    if (!binding.equals(displayedBinding)) {
      displayedBinding = binding;
      code.setText("");
    }
    String text;
    if (!wifi) text = "Connect to Wi-Fi (without VPN).";
    else if (!supported()) text = "Fingerprint-only authentication unavailable.";
    else if (auth != null) text = "Touch the fingerprint reader.";
    else if (state.optBoolean("starting")) text = "Preparing secure connection…";
    else if (phase.equals("waiting"))
      text =
          "Open on your laptop:\n"
              + state.optString("url")
              + "\n\nSelect Connect.\n"
              + state.optInt("remaining")
              + " s";
    else if (pending)
      text =
          "Laptop: "
              + state.optString("peer")
              + "\nEnter the two digits shown on that laptop, then verify your fingerprint.\n"
              + state.optInt("remaining")
              + " s";
    else if (phase.equals("approved")) text = "Connecting laptop…";
    else if (phase.equals("connected"))
      text =
          "Connected\n"
              + state.optString("url")
              + "\n"
              + state.optInt("remaining")
              + " s remaining";
    else if (configured) text = "Connect a laptop on this Wi-Fi.";
    else text = "Set up HTTPS once before connecting.";
    if (!active && configured && auth == null)
      text +=
          "\n\n"
              + "First-time setup: export the certificate, compare SHA-256, then trust it on the"
              + " laptop. Never bypass a certificate warning.\n"
              + state.optString("certificate");
    if (!state.optString("error").isEmpty() && !active) text += "\n" + state.optString("error");
    details.setText(text);
    generate.setContentDescription(configured ? "Replace certificate" : "Set up HTTPS");
    generate.setVisibility(!active ? android.view.View.VISIBLE : android.view.View.GONE);
    export.setVisibility(
        !active && configured ? android.view.View.VISIBLE : android.view.View.GONE);
    start.setVisibility(!active ? android.view.View.VISIBLE : android.view.View.GONE);
    code.setVisibility(pending ? android.view.View.VISIBLE : android.view.View.GONE);
    code.setEnabled(pending && auth == null && !busy);
    approve.setVisibility(pending ? android.view.View.VISIBLE : android.view.View.GONE);
    disconnect.setVisibility(active ? android.view.View.VISIBLE : android.view.View.GONE);
    generate.setEnabled(!busy && !active && wifi);
    export.setEnabled(!busy && !active && configured);
    start.setEnabled(!busy && !active && configured && supported());
    approve.setEnabled(
        !busy
            && pending
            && auth == null
            && supported()
            && code.getText().toString().matches("[0-9]{2}"));
    disconnect.setEnabled(active);
  }

  private void authenticate() {
    if (auth != null || busy || !supported() || !state.optString("state").equals("pending")) return;
    final String binding = state.optString("binding"), digits = code.getText().toString();
    if (!digits.matches("[0-9]{2}")) return;
    if (!binding.matches("[0-9a-f]{64}")) return;
    FingerprintManager fm = owner.getSystemService(FingerprintManager.class);
    final CancellationSignal signal = new CancellationSignal();
    auth = signal;
    render();
    ui.postDelayed(
        () -> {
          if (auth == signal) {
            cancelAuthentication();
            render();
          }
        },
        20000);
    try {
      fm.authenticate(
          null,
          signal,
          0,
          new FingerprintManager.AuthenticationCallback() {
            @Override
            public void onAuthenticationSucceeded(FingerprintManager.AuthenticationResult result) {
              if (auth != signal || dialog == null || !dialog.isShowing()) return;
              auth = null;
              signal.cancel();
              run(() -> LaptopSession.approve(owner, binding, digits));
            }

            @Override
            public void onAuthenticationFailed() {
              if (auth == signal) {
                cancelAuthentication();
                render();
                Toast.makeText(owner, "Fingerprint not matched", Toast.LENGTH_SHORT).show();
              }
            }

            @Override
            public void onAuthenticationError(int code, CharSequence message) {
              if (auth == signal) {
                cancelAuthentication();
                render();
                Toast.makeText(
                        owner, "Fingerprint approval canceled or unavailable", Toast.LENGTH_SHORT)
                    .show();
              }
            }
          },
          ui);
    } catch (RuntimeException e) {
      cancelAuthentication();
      render();
    }
  }

  void cancelAuthentication() {
    CancellationSignal old = auth;
    auth = null;
    if (old != null) old.cancel();
  }

  void destroy() {
    cancelAuthentication();
    ui.removeCallbacksAndMessages(null);
    if (dialog != null) dialog.dismiss();
  }
}
