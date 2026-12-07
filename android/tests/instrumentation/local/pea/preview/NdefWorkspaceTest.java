package local.pea.preview;
import android.nfc.NdefMessage;
import android.nfc.NdefRecord;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.Arrays;

public final class NdefWorkspaceTest {
    private static void check(boolean ok,String message){if(!ok)throw new AssertionError(message);}
    public static void main(String[] args) throws Exception {
        NdefRecord text=NdefRecord.createTextRecord("it","Ciao, mondo!");
        NdefRecord uri=NdefRecord.createUri("https://example.org/nfc");
        byte[] binary=new byte[4097];
        for(int i=0;i<binary.length;i++)binary[i]=(byte)i;
        NdefRecord unknown=NdefRecord.createMime("application/octet-stream",binary);
        NdefMessage original=new NdefMessage(new NdefRecord[]{text,uri,unknown});
        JSONObject described=NdefWorkspace.describe(original);
        JSONArray rows=described.getJSONArray("records");
        check(rows.length()==3,"all records");
        check(rows.getJSONObject(0).getString("text").equals("Ciao, mondo!"),"decoded text");
        check(rows.getJSONObject(1).getString("text").equals("https://example.org/nfc"),"decoded URI");
        check(Arrays.equals(binary,Base64.decode(rows.getJSONObject(2).getString("payload"),Base64.DEFAULT)),"full binary payload");
        check(Arrays.equals(original.toByteArray(),NdefWorkspace.decode(described.getString("data")).toByteArray()),"message roundtrip");
        JSONArray order=new JSONArray();
        order.put(rows.getJSONObject(2).getString("data")).put(rows.getJSONObject(0).getString("data"));
        JSONObject combined=NdefWorkspace.combine(order.toString());
        NdefRecord[] result=NdefWorkspace.decode(combined.getString("data")).getRecords();
        check(result.length==2&&result[0].equals(unknown)&&result[1].equals(text),"preserve unknown payload and ordering");
        check(new JSONObject(NdefWorkspace.response(()->NdefWorkspace.describe(NdefWorkspace.decode("bad!")))).has("error"),"malformed input");
        JSONObject encoded=NdefWorkspace.describe(new NdefMessage(NdefFormats.encodeForWrite("text","Italiano: è già qui","")));
        check(encoded.getJSONArray("records").getJSONObject(0).getString("text").equals("Italiano: è già qui"),"UTF-8");
        System.out.println("PASS: native NDEF decoding, 4097-byte binary payload, exact canonical roundtrip, ordering, invalid input and Unicode encoding");
    }
}
