package local.pea.preview;

import android.nfc.NdefMessage;
import android.nfc.NdefRecord;
import java.net.URI;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/** Encode user-entered public NDEF content, not card identities or credentials. */
final class NdefFormats {
    private static NdefRecord website(String text) {
        URI uri;
        try {uri=URI.create(text);} catch(RuntimeException e){throw new IllegalArgumentException("Enter a valid website URL.");}
        if(uri.getHost()==null||uri.getUserInfo()!=null||!("http".equalsIgnoreCase(uri.getScheme())||"https".equalsIgnoreCase(uri.getScheme())))
            throw new IllegalArgumentException("Enter an HTTP or HTTPS website URL.");
        return NdefRecord.createUri(uri.toASCIIString());
    }
    static byte[] encode(String format,String input,String title) {
        return encode(format,input,title,1800,2048);
    }
    static byte[] encodeForWrite(String format,String input,String title) {
        return encode(format,input,title,16384,17000);
    }
    private static byte[] encode(String format,String input,String title,int maxInput,int maxEncoded) {
        if(input==null||input.trim().isEmpty()||input.getBytes(StandardCharsets.UTF_8).length>maxInput)
            throw new IllegalArgumentException("Enter content up to "+maxInput+" UTF-8 bytes.");
        String text=input.trim();
        NdefRecord record;
        switch(format==null?"":format) {
            case "text":record=NdefRecord.createTextRecord("en",input);break;
            case "url":record=website(text);break;
            case "email":
                if(!text.matches("[A-Za-z0-9._+%-]+@[A-Za-z0-9.-]+\\.[A-Za-z]{2,63}"))throw new IllegalArgumentException("Enter an email address.");
                record=NdefRecord.createUri("mailto:"+text);break;
            case "phone": case "sms":
                text=text.replaceAll("[ ()-]","");
                if(!text.matches("\\+?[0-9]{3,20}"))throw new IllegalArgumentException("Enter a phone number.");
                record=NdefRecord.createUri(("sms".equals(format)?"sms:":"tel:")+text);break;
            case "geo":
                try {
                    String[] coords=text.split(",",-1);
                    if(coords.length!=2)throw new IllegalArgumentException();
                    double lat=Double.parseDouble(coords[0].trim()),lon=Double.parseDouble(coords[1].trim());
                    if(!Double.isFinite(lat)||!Double.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)throw new IllegalArgumentException();
                    record=NdefRecord.createUri("geo:"+lat+","+lon);
                }catch(RuntimeException e){throw new IllegalArgumentException("Enter latitude and longitude, separated by a comma.");}
                break;
            case "contact":
                text=text.replace("\r\n","\n").replace('\r','\n');
                String upper=text.toUpperCase(Locale.ROOT);
                if(!upper.startsWith("BEGIN:VCARD\n")||!upper.endsWith("\nEND:VCARD")||!upper.contains("\nVERSION:")||!upper.contains("\nFN:")||upper.indexOf("\nBEGIN:VCARD")>=0)
                    throw new IllegalArgumentException("Enter one valid vCard with VERSION and FN fields.");
                record=NdefRecord.createMime("text/vcard",(text.replace("\n","\r\n")+"\r\n").getBytes(StandardCharsets.UTF_8));
                break;
            case "poster":
                if(title==null||title.trim().isEmpty()||title.getBytes(StandardCharsets.UTF_8).length>320)throw new IllegalArgumentException("Enter a title up to 320 UTF-8 bytes.");
                byte[] nested=new NdefMessage(new NdefRecord[]{website(text),NdefRecord.createTextRecord("en",title)}).toByteArray();
                record=new NdefRecord(NdefRecord.TNF_WELL_KNOWN,NdefRecord.RTD_SMART_POSTER,new byte[0],nested);
                break;
            default:throw new IllegalArgumentException("Unsupported NDEF format.");
        }
        byte[] encoded=new NdefMessage(new NdefRecord[]{record}).toByteArray();
        if(encoded.length>maxEncoded)throw new IllegalArgumentException("NDEF exceeds "+maxEncoded+" bytes.");
        return encoded;
    }
}
