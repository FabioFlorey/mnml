package local.pea.preview;

import android.nfc.NdefMessage;
import android.nfc.NdefRecord;
import android.nfc.Tag;
import android.nfc.tech.IsoDep;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Arrays;

/** Existing NFC key-exchange read protocol, with no Activity state. */
final class MeshNfcExchange {
  static final String MIME = "application/vnd.mnml.openpgp-key";

  private MeshNfcExchange() {}

  private static byte[] meshApdu(IsoDep iso, byte[] command, int expected) throws IOException {
    byte[] response = iso.transceive(command);
    if (response == null
        || response.length != expected + 2
        || response[expected] != (byte) 0x90
        || response[expected + 1] != 0) throw new IOException("NFC response");
    return Arrays.copyOf(response, expected);
  }

  private static byte[] meshReadFile(IsoDep iso, int offset, int size) throws IOException {
    return meshApdu(
        iso, new byte[] {0, (byte) 0xb0, (byte) (offset >>> 8), (byte) offset, (byte) size}, size);
  }

  static String readKey(Tag tag) throws Exception {
    IsoDep iso = IsoDep.get(tag);
    if (iso == null) throw new IOException("Not ISO-DEP");
    try {
      iso.connect();
      iso.setTimeout(2000);
      meshApdu(
          iso,
          new byte[] {
            0,
            (byte) 0xa4,
            4,
            0,
            10,
            (byte) 0xf0,
            0x6d,
            0x6e,
            0x6d,
            0x6c,
            0x4d,
            0x45,
            0x53,
            0x48,
            1,
            0
          },
          0);
      meshApdu(iso, new byte[] {0, (byte) 0xa4, 0, 0x0c, 2, (byte) 0xe1, 4}, 0);
      byte[] length = meshReadFile(iso, 0, 2);
      int size = (length[0] & 255) * 256 + (length[1] & 255);
      if (size < 1 || size > 2048) throw new IOException("NDEF size");
      ByteArrayOutputStream data = new ByteArrayOutputStream();
      for (int offset = 0; offset < size; ) {
        int count = Math.min(240, size - offset);
        data.write(meshReadFile(iso, offset + 2, count));
        offset += count;
      }
      NdefRecord[] records = new NdefMessage(data.toByteArray()).getRecords();
      if (records.length != 1
          || records[0].getTnf() != NdefRecord.TNF_MIME_MEDIA
          || !MIME.equals(new String(records[0].getType(), StandardCharsets.US_ASCII)))
        throw new IOException("NDEF type");
      byte[] payload = records[0].getPayload();
      if (payload.length > MeshProtocol.MAX_KEY_TEXT) throw new IOException("Key size");
      String key = new String(payload, StandardCharsets.US_ASCII);
      if (!key.startsWith("-----BEGIN PGP PUBLIC KEY BLOCK-----")
          && !key.startsWith("-----BEGIN PGP MESSAGE-----")) throw new IOException("Key format");
      return key;
    } finally {
      try {
        iso.close();
      } catch (IOException ignored) {
      }
    }
  }
}
