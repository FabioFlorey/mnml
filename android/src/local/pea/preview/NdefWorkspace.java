package local.pea.preview;

import android.nfc.NdefMessage;
import android.nfc.NdefRecord;
import android.net.Uri;
import android.util.Base64;
import org.json.JSONArray;
import org.json.JSONObject;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;

/** Portable NDEF messages, not physical card images or protocol sessions. */
final class NdefWorkspace {
    static final int MAX_BYTES=65534,MAX_RECORDS=512;
    private static String base64(byte[] data){return Base64.encodeToString(data,Base64.NO_WRAP);}
    static NdefMessage decode(String encoded) throws Exception {
        if(encoded==null||encoded.isEmpty()||encoded.length()>((MAX_BYTES+2)/3)*4)
            throw new IllegalArgumentException("NDEF message exceeds 65534 bytes or is empty.");
        byte[] bytes=Base64.decode(encoded,Base64.DEFAULT);
        if(bytes.length==0||bytes.length>MAX_BYTES)throw new IllegalArgumentException("Invalid NDEF size.");
        return new NdefMessage(bytes);
    }
    static JSONObject describe(NdefMessage message) throws Exception {
        JSONObject out=new JSONObject();
        byte[] bytes=message.toByteArray();
        if(bytes.length>MAX_BYTES)throw new IllegalArgumentException("NDEF exceeds the 65534-byte workspace limit.");
        out.put("data",base64(bytes)).put("size",bytes.length);
        JSONArray records=new JSONArray();
        if(message.getRecords().length>MAX_RECORDS)throw new IllegalArgumentException("NDEF exceeds the 512-record workspace limit.");
        for(NdefRecord r:message.getRecords()){
            byte[] p=r.getPayload();
            JSONObject row=new JSONObject().put("tnf",r.getTnf()).put("type",base64(r.getType()))
                .put("id",base64(r.getId())).put("payload",base64(p))
                .put("data",base64(new NdefMessage(new NdefRecord[]{r}).toByteArray()));
            String format="",text="",title="",label="Record";
            if(r.getTnf()==NdefRecord.TNF_EMPTY)label="Empty record";
            else if(r.getTnf()==NdefRecord.TNF_WELL_KNOWN&&Arrays.equals(r.getType(),NdefRecord.RTD_TEXT)&&p.length>0){
                int offset=1+(p[0]&63);
                if(offset<=p.length){
                    format="text";label="Text";
                    text=new String(p,offset,p.length-offset,(p[0]&128)!=0?StandardCharsets.UTF_16:StandardCharsets.UTF_8);
                }
            }else if(r.getTnf()==NdefRecord.TNF_WELL_KNOWN&&Arrays.equals(r.getType(),NdefRecord.RTD_SMART_POSTER)){
                label="Smart Poster";
                try{
                    for(NdefRecord sub:new NdefMessage(p).getRecords()){
                        Uri uri=sub.toUri();
                        if(uri!=null&&text.isEmpty())text=uri.toString();
                        byte[] sp=sub.getPayload();
                        if(sub.getTnf()==NdefRecord.TNF_WELL_KNOWN&&Arrays.equals(sub.getType(),NdefRecord.RTD_TEXT)&&sp.length>0){
                            int start=1+(sp[0]&63);
                            if(start<=sp.length&&title.isEmpty())title=new String(sp,start,sp.length-start,(sp[0]&128)!=0?StandardCharsets.UTF_16:StandardCharsets.UTF_8);
                        }
                    }
                    if(!text.isEmpty()&&!title.isEmpty())format="poster";
                }catch(Exception ignored){}
            }else{
                Uri uri=r.toUri();String mime=r.toMimeType();
                if(uri!=null){
                    label="URI";text=uri.toString();
                    String scheme=uri.getScheme();
                    if("http".equalsIgnoreCase(scheme)||"https".equalsIgnoreCase(scheme)){format="url";label="Website";}
                    else if("mailto".equalsIgnoreCase(scheme)){format="email";label="Email";text=uri.getSchemeSpecificPart();}
                    else if("tel".equalsIgnoreCase(scheme)){format="phone";label="Telephone";text=uri.getSchemeSpecificPart();}
                    else if("sms".equalsIgnoreCase(scheme)){format="sms";label="SMS";text=uri.getSchemeSpecificPart();}
                    else if("geo".equalsIgnoreCase(scheme)){format="geo";label="Location";text=uri.getSchemeSpecificPart();}
                }else if(mime!=null){
                    label=mime;
                    if(mime.startsWith("text/")||"application/json".equals(mime)||"application/vcard".equals(mime))
                        text=new String(p,StandardCharsets.UTF_8);
                    if("text/vcard".equals(mime)||"application/vcard".equals(mime))format="contact";
                }else if(r.getType().length>0)label="TNF "+r.getTnf()+" · "+new String(r.getType(),StandardCharsets.UTF_8);
            }
            row.put("label",label).put("format",format).put("text",text).put("title",title);
            records.put(row);
        }
        return out.put("records",records);
    }
    static JSONObject combine(String json) throws Exception{
        if(json==null||json.length()>MAX_BYTES*4)throw new IllegalArgumentException("Message is too large.");
        JSONArray list=new JSONArray(json);
        if(list.length()==0)throw new IllegalArgumentException("Add at least one record.");
        ArrayList<NdefRecord> records=new ArrayList<>();
        long size=0;
        for(int i=0;i<list.length();i++){
            NdefMessage msg=decode(list.getString(i));
            size+=msg.toByteArray().length;
            if(size>MAX_BYTES)throw new IllegalArgumentException("NDEF exceeds 65534 bytes.");
            records.addAll(Arrays.asList(msg.getRecords()));
            if(records.size()>MAX_RECORDS)throw new IllegalArgumentException("NDEF exceeds the 512-record workspace limit.");
        }
        return describe(new NdefMessage(records.toArray(new NdefRecord[0])));
    }
    static String response(Work work){
        try{return work.run().toString();}
        catch(IllegalArgumentException e){return error(e.getMessage()==null?"Invalid NDEF message.":e.getMessage());}
        catch(Exception e){return error("Invalid or unsupported NDEF message.");}
    }
    interface Work{JSONObject run() throws Exception;}
    static String error(String message){try{return new JSONObject().put("error",message).toString();}catch(Exception ignored){return "{\"error\":\"Invalid NDEF message.\"}";}}
}
