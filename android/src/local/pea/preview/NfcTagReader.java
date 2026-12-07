package local.pea.preview;

import android.nfc.NdefMessage;
import android.nfc.Tag;
import android.nfc.tech.IsoDep;
import android.nfc.tech.MifareClassic;
import android.nfc.tech.MifareUltralight;
import android.nfc.tech.Ndef;
import android.nfc.tech.NdefFormatable;
import android.nfc.tech.NfcA;
import android.nfc.tech.NfcB;
import android.nfc.tech.NfcBarcode;
import android.nfc.tech.NfcF;
import android.nfc.tech.NfcV;
import org.json.JSONObject;

/** Tag inspection, independent of Activity and WebView lifecycle. */
final class NfcTagReader {
  private NfcTagReader() {}

  static String inspect(Tag tag, boolean identifyOnly, java.util.function.BooleanSupplier active) {
    NdefMessage message = null;
    String kind = "NFC tag";
    StringBuilder b =
        new StringBuilder("Identifier (hex): ")
            .append(HexStrings.boundedUppercase(tag.getId()))
            .append('\n')
            .append(NfcIdentity.identifierDetails(tag.getId()));
    for (String tech : tag.getTechList())
      b.append("Technology: ").append(tech.substring(tech.lastIndexOf('.') + 1)).append('\n');
    try {
      NfcA a = NfcA.get(tag);
      if (a != null)
        b.append("ATQA: ")
            .append(HexStrings.boundedUppercase(a.getAtqa()))
            .append("\nSAK: ")
            .append(Integer.toHexString(a.getSak() & 255))
            .append('\n');
      NfcB nb = NfcB.get(tag);
      if (nb != null)
        b.append("Application data: ")
            .append(HexStrings.boundedUppercase(nb.getApplicationData()))
            .append("\nProtocol info: ")
            .append(HexStrings.boundedUppercase(nb.getProtocolInfo()))
            .append('\n');
      NfcF f = NfcF.get(tag);
      if (f != null)
        b.append("System code: ")
            .append(HexStrings.boundedUppercase(f.getSystemCode()))
            .append("\nManufacturer: ")
            .append(HexStrings.boundedUppercase(f.getManufacturer()))
            .append('\n');
      NfcV v = NfcV.get(tag);
      if (v != null)
        b.append("DSFID: ").append(Integer.toHexString(v.getDsfId() & 255)).append('\n');
      IsoDep iso = IsoDep.get(tag);
      if (iso != null)
        b.append("Historical bytes: ")
            .append(HexStrings.boundedUppercase(iso.getHistoricalBytes()))
            .append("\nHigher-layer response: ")
            .append(HexStrings.boundedUppercase(iso.getHiLayerResponse()))
            .append('\n');
      NfcBarcode barcode = NfcBarcode.get(tag);
      if (barcode != null)
        b.append("NFC barcode: ")
            .append(HexStrings.boundedUppercase(barcode.getBarcode()))
            .append("\nBarcode type: ")
            .append(barcode.getType())
            .append("\n");
      MifareClassic classic = MifareClassic.get(tag);
      if (classic != null)
        b.append("MIFARE Classic capacity: ")
            .append(classic.getSize())
            .append(" bytes\nSectors: ")
            .append(classic.getSectorCount())
            .append("\n");
      MifareUltralight ultra = MifareUltralight.get(tag);
      if (ultra != null) b.append("MIFARE Ultralight type: ").append(ultra.getType()).append("\n");
      Ndef n = Ndef.get(tag);
      kind =
          a != null
              ? NfcIdentity.typeA(a.getSak(), iso != null, classic != null, ultra != null)
              : v != null
                  ? "NFC-V (ISO 15693)"
                  : f != null
                      ? "NFC-F (FeliCa-compatible)"
                      : iso != null
                          ? "ISO-DEP (NFC-B)"
                          : nb != null ? "NFC-B" : barcode != null ? "NFC barcode" : "NFC tag";
      b.append("\nDetected chip: ").append(kind).append('\n');
      if (classic == null && a != null && kind.contains("MIFARE Classic"))
        b.append("Classic sector interface not exposed by this scan/device.\n");
      if (identifyOnly) {
        b.append(
            "NDEF: Not checked (chip identification mode).\n"
                + "Use the normal scan to read an NDEF message.");
        return snapshot(tag, kind, b.toString(), null);
      }
      if (n == null) {
        b.append(NdefFormatable.get(tag) != null ? "NDEF: Not formatted" : "NDEF: Not detected");
      } else {
        b.append("NDEF type: ")
            .append(n.getType())
            .append("\nCapacity: ")
            .append(n.getMaxSize())
            .append(" bytes\nWritable: ")
            .append(n.isWritable() ? "yes" : "no")
            .append('\n');
        try {
          message = n.getCachedNdefMessage();
          if (message == null) {
            try {
              n.connect();
              message = n.getNdefMessage();
            } finally {
              n.close();
            }
          }
          if (message == null) b.append("Empty NDEF message.\n");
          else b.append("Message: ").append(message.toByteArray().length).append(" bytes\n");
        } catch (Exception e) {
          b.append("NDEF message could not be read.\n");
        }
      }
      if (active.getAsBoolean()) {
        if (a != null
            && iso == null
            && classic == null
            && (ultra != null || (a.getSak() & 255) == 0)) {
          int end =
              ultra == null
                  ? 0
                  : ultra.getType() == MifareUltralight.TYPE_ULTRALIGHT
                      ? 16
                      : ultra.getType() == MifareUltralight.TYPE_ULTRALIGHT_C ? 40 : 0;
          try {
            a.connect();
            a.setTimeout(750);
            b.append(NfcPublicMemory.type2(a::transceive, active, end));
          } catch (Exception e) {
            b.append("\nType 2 memory connection unavailable.\n");
          } finally {
            try {
              a.close();
            } catch (Exception ignored) {
            }
          }
        } else if (v != null) {
          try {
            v.connect();
            b.append(NfcPublicMemory.vicinity(v::transceive, active, tag.getId()));
          } catch (Exception e) {
            b.append("\nISO 15693 memory connection unavailable.\n");
          } finally {
            try {
              v.close();
            } catch (Exception ignored) {
            }
          }
        } else if (n == null || message == null) {
          b.append(
              "\nNo standard unauthenticated memory reader is available for this chip type.\n");
        }
      }
    } catch (SecurityException e) {
      b.append("\nTag data unavailable. Scan again.");
    } catch (Exception e) {
      b.append("\nUnable to read tag data.");
    }
    return snapshot(tag, kind, b.toString(), message);
  }

  private static String snapshot(Tag tag, String kind, String info, NdefMessage message) {
    return NdefWorkspace.response(
        () -> {
          JSONObject out =
              new JSONObject()
                  .put("uid", HexStrings.boundedUppercase(tag.getId()))
                  .put("kind", kind)
                  .put("info", info);
          if (message != null) {
            try {
              out.put("message", NdefWorkspace.describe(message));
            } catch (Exception e) {
              out.put("info", info + "\nNDEF exceeds workspace capacity or could not be decoded.");
            }
          }
          return out;
        });
  }
}
