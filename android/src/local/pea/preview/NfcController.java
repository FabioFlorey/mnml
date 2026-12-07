package local.pea.preview;

import android.app.Activity;
import android.content.ComponentName;
import android.content.pm.PackageManager;
import android.nfc.NdefMessage;
import android.nfc.NdefRecord;
import android.nfc.NfcAdapter;
import android.nfc.cardemulation.CardEmulation;
import android.os.Handler;
import android.webkit.WebView;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import org.json.JSONObject;

/** Single owner of NFC reader/HCE modes and bounded mesh exchange. */
final class NfcController {
  interface Host {
    boolean resumed();

    String path();

    boolean onPage(String path);

    WebView web();

    MeshRadio mesh();
  }

  private final Activity activity;
  private final Handler ui;
  private final Host host;
  private NfcAdapter adapter;
  private CardEmulation hce;
  private ComponentName service;
  private volatile long epoch;
  private volatile boolean reading;
  private boolean emulating;
  private Runnable timeout;

  NfcController(Activity activity, Handler ui, Host host) {
    this.activity = activity;
    this.ui = ui;
    this.host = host;
  }

  void initialize() {
    adapter = NfcAdapter.getDefaultAdapter(activity);
    service = new ComponentName(activity, NdefService.class);
    if (adapter != null
        && activity
            .getPackageManager()
            .hasSystemFeature(PackageManager.FEATURE_NFC_HOST_CARD_EMULATION)) {
      try {
        hce = CardEmulation.getInstance(adapter);
        hce.removeAidsForService(service, CardEmulation.CATEGORY_OTHER);
      } catch (RuntimeException ignored) {
        hce = null;
      }
    }
  }

  void event(String state, String message) {
    if (host.onPage("/nfc/"))
      host.web()
          .evaluateJavascript(
              "window.peaNfcEvent&&window.peaNfcEvent("
                  + JSONObject.quote(state)
                  + ","
                  + JSONObject.quote(message)
                  + ")",
              null);
  }

  private boolean ready() {
    if (adapter == null) {
      event("idle", "NFC is not available on this device.");
      return false;
    }
    if (!adapter.isEnabled()) {
      event("idle", "Enable NFC in Android settings.");
      return false;
    }
    return true;
  }

  void stop(boolean report) {
    epoch++;
    if (timeout != null) {
      ui.removeCallbacks(timeout);
      timeout = null;
    }
    NdefService.disarm();
    if (reading && adapter != null)
      try {
        adapter.disableReaderMode(activity);
      } catch (RuntimeException ignored) {
      }
    if (emulating && hce != null) {
      try {
        hce.unsetPreferredService(activity);
      } catch (RuntimeException ignored) {
      }
      try {
        hce.removeAidsForService(service, CardEmulation.CATEGORY_OTHER);
      } catch (RuntimeException ignored) {
      }
    }
    if (reading || emulating)
      activity.getWindow().clearFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
    reading = emulating = false;
    if (report) event("idle", "Stopped.");
  }

  void startRead(boolean continuous, boolean identifyOnly) {
    stop(false);
    if (!ready()) return;
    final long token = epoch;
    try {
      reading = true;
      adapter.enableReaderMode(
          activity,
          tag -> {
            if (!activeWrite(token)) return;
            String data = NfcTagReader.inspect(tag, identifyOnly, () -> activeWrite(token));
            activity.runOnUiThread(
                () -> {
                  if (token != epoch || !host.resumed() || !reading || !host.onPage("/nfc/"))
                    return;
                  if (!continuous) stop(false);
                  event(continuous ? "scan" : "result", data);
                });
          },
          NfcAdapter.FLAG_READER_NFC_A
              | NfcAdapter.FLAG_READER_NFC_B
              | NfcAdapter.FLAG_READER_NFC_F
              | NfcAdapter.FLAG_READER_NFC_V
              | NfcAdapter.FLAG_READER_NFC_BARCODE
              | (identifyOnly ? NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK : 0),
          null);
      activity.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
      event(
          "reading",
          identifyOnly
              ? "Identifying chip. Hold the bracelet against the NFC antenna."
              : "Reading NFC. Hold the tag still until detected.");
    } catch (RuntimeException e) {
      stop(false);
      event("idle", "Unable to start NFC reader.");
    }
  }

  private boolean activeWrite(long token) {
    return token == epoch && host.resumed() && reading && "/nfc/".equals(host.path());
  }

  void startWrite(String format, String text, String title, boolean replace, boolean initialize) {
    try {
      startWriteMessage(
          new NdefMessage(NdefFormats.encodeForWrite(format, text, title)), replace, initialize);
    } catch (Exception e) {
      stop(false);
      event(
          "idle",
          e instanceof IllegalArgumentException && e.getMessage() != null
              ? e.getMessage()
              : "Invalid NDEF message.");
    }
  }

  void startWriteMessage(final NdefMessage message, boolean replace, boolean initialize) {
    stop(false);
    if (!ready()) return;
    try {
      final long token = epoch;
      final java.util.concurrent.atomic.AtomicBoolean claimed =
          new java.util.concurrent.atomic.AtomicBoolean();
      reading = true;
      adapter.enableReaderMode(
          activity,
          tag -> {
            if (!activeWrite(token) || !claimed.compareAndSet(false, true)) return;
            String result =
                NdefWriter.write(tag, message, replace, initialize, () -> activeWrite(token));
            activity.runOnUiThread(
                () -> {
                  if (!activeWrite(token) || !host.onPage("/nfc/")) return;
                  stop(false);
                  event("idle", result);
                });
          },
          NfcAdapter.FLAG_READER_NFC_A
              | NfcAdapter.FLAG_READER_NFC_B
              | NfcAdapter.FLAG_READER_NFC_F
              | NfcAdapter.FLAG_READER_NFC_V,
          null);
      activity.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
      event("writing", "Hold a writable tag near the phone until writing finishes.");
    } catch (IllegalArgumentException e) {
      stop(false);
      event("idle", e.getMessage() == null ? "Invalid NDEF content." : e.getMessage());
    } catch (Exception e) {
      stop(false);
      event("idle", "Unable to start NFC writer.");
    }
  }

  void startEmulate(String format, String text, String title) {
    try {
      startEmulateMessage(NdefFormats.encode(format, text, title));
    } catch (Exception e) {
      stop(false);
      event(
          "idle",
          e instanceof IllegalArgumentException && e.getMessage() != null
              ? e.getMessage()
              : "Invalid NDEF message.");
    }
  }

  void startEmulateMessage(byte[] ndef) {
    stop(false);
    if (!ready()) return;
    if (hce == null) {
      event("idle", "Card emulation is not supported on this device.");
      return;
    }
    try {
      if (ndef.length > 2048) throw new IllegalArgumentException("NDEF exceeds 2048 bytes");
      emulating = true;
      if (!hce.registerAidsForService(
              service, CardEmulation.CATEGORY_OTHER, Collections.singletonList(Type4.AID))
          || !hce.setPreferredService(activity, service)) throw new IllegalStateException();
      NdefService.arm(ndef);
      activity.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
      event("emulating", "Ready. Hold near an NDEF reader.");
    } catch (IllegalArgumentException e) {
      stop(false);
      event("idle", e.getMessage() == null ? "Invalid NDEF content." : e.getMessage());
    } catch (RuntimeException e) {
      stop(false);
      event("idle", "Unable to start card emulation.");
    }
  }

  private void meshNfcEvent(int token, int request, String state, String key) {
    if (host.resumed() && host.onPage("/tools/"))
      host.web()
          .evaluateJavascript(
              "window.peaMeshNfc&&window.peaMeshNfc("
                  + token
                  + ","
                  + request
                  + ","
                  + JSONObject.quote(state)
                  + ","
                  + JSONObject.quote(key)
                  + ")",
              null);
  }

  void startMeshNfc(String mode, String type, String recipient, int token, int request) {
    stop(false);
    MeshRadio mesh = host.mesh();
    if (mesh == null) return;
    mesh.clearTap();
    if ("stop".equals(mode)) {
      meshNfcEvent(token, request, "Stopped", "");
      return;
    }
    if (!mesh.canExchange()) {
      meshNfcEvent(token, request, "Create a session first", "");
      return;
    }
    if (adapter == null || !adapter.isEnabled()) {
      meshNfcEvent(token, request, "Enable NFC", "");
      return;
    }
    final long nfcEpoch = epoch;
    try {
      if ("share".equals(mode)) {
        if (hce == null) throw new IllegalStateException();
        String key = mesh.shareText(type, recipient);
        if (key.isEmpty()) throw new IllegalStateException();
        byte[] ndef =
            new NdefMessage(
                    NdefRecord.createMime(
                        MeshNfcExchange.MIME, key.getBytes(StandardCharsets.US_ASCII)))
                .toByteArray();
        if (ndef.length > 2048) throw new IllegalArgumentException();
        emulating = true;
        if (!hce.registerAidsForService(
                service, CardEmulation.CATEGORY_OTHER, Collections.singletonList(Type4.MESH_AID))
            || !hce.setPreferredService(activity, service)) throw new IllegalStateException();
        NdefService.arm(ndef, true);
        meshNfcEvent(token, request, "Ready to share. Tap the receiving phone.", "");
      } else if ("receive".equals(mode)) {
        reading = true;
        java.util.concurrent.atomic.AtomicBoolean claimed =
            new java.util.concurrent.atomic.AtomicBoolean();
        adapter.enableReaderMode(
            activity,
            tag -> {
              if (epoch != nfcEpoch
                  || !host.resumed()
                  || !reading
                  || !claimed.compareAndSet(false, true)) return;
              String key = "";
              try {
                key = MeshNfcExchange.readKey(tag);
              } catch (Exception ignored) {
              }
              final String result = key;
              activity.runOnUiThread(
                  () -> {
                    if (epoch != nfcEpoch
                        || !host.resumed()
                        || !reading
                        || !host.onPage("/tools/")
                        || !mesh.canExchange()) return;
                    if (result.isEmpty()) {
                      claimed.set(false);
                      meshNfcEvent(
                          token,
                          request,
                          "No compatible key received. Reposition both phones and retry.",
                          "");
                      return;
                    }
                    stop(false);
                    meshNfcEvent(token, request, "Public key received. Verify and import.", "");
                    mesh.receivedTap(result);
                  });
            },
            NfcAdapter.FLAG_READER_NFC_A
                | NfcAdapter.FLAG_READER_SKIP_NDEF_CHECK
                | NfcAdapter.FLAG_READER_NO_PLATFORM_SOUNDS,
            null);
        meshNfcEvent(token, request, "Ready to receive. Tap the sharing phone.", "");
      } else throw new IllegalArgumentException();
      activity.getWindow().addFlags(android.view.WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
      timeout =
          () -> {
            if (epoch == nfcEpoch) {
              stop(false);
              meshNfcEvent(token, request, "NFC exchange timed out", "");
            }
          };
      ui.postDelayed(timeout, 60000);
    } catch (Exception e) {
      stop(false);
      meshNfcEvent(token, request, "NFC exchange unavailable", "");
    }
  }
}
