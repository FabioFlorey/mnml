package local.pea.preview;

import android.nfc.NdefMessage;
import android.nfc.NdefRecord;
import android.nfc.Tag;
import android.nfc.TagLostException;
import android.nfc.tech.Ndef;
import android.nfc.tech.NdefFormatable;
import java.io.IOException;
import java.util.Arrays;
import java.util.function.BooleanSupplier;

/** One explicitly armed NDEF write, using the Android tag APIs. */
final class NdefWriter {
    static String write(Tag tag,NdefMessage message,boolean replace,boolean initialize,BooleanSupplier active){
        boolean attempted=false,written=false;
        try{
            if(!active.getAsBoolean())return "Stopped.";
            Ndef n=Ndef.get(tag);
            if(n!=null){
                try{
                    n.connect();
                    NdefMessage current=n.getNdefMessage();
                    boolean occupied=false;
                    if(current!=null)for(NdefRecord r:current.getRecords())if(r.getTnf()!=NdefRecord.TNF_EMPTY){occupied=true;break;}
                    byte[] data=message.toByteArray();
                    String error=NdefWritePolicy.check(n.isWritable(),n.getMaxSize(),data.length,occupied,replace);
                    if(error!=null)return error;
                    if(!active.getAsBoolean())return "Stopped.";
                    attempted=true;
                    n.writeNdefMessage(message);written=true;
                    NdefMessage readback=n.getNdefMessage();
                    return readback!=null&&Arrays.equals(data,readback.toByteArray())?"Written and verified.":"Written; scan again to verify.";
                }finally{try{n.close();}catch(IOException ignored){}}
            }
            NdefFormatable f=NdefFormatable.get(tag);
            if(f==null)return "This tag does not support NDEF writing.";
            if(!initialize)return "Tag is not formatted. Enable Format unformatted tag to initialize it.";
            try{
                f.connect();
                if(!active.getAsBoolean())return "Stopped.";
                attempted=true;f.format(message);written=true;
                return "Formatted and written. Scan again to verify.";
            }finally{try{f.close();}catch(IOException ignored){}}
        }catch(TagLostException e){
            return written?"Written; scan again to verify.":attempted?"Connection lost during writing. Read the tag before retrying.":"Tag moved. Try again.";
        }catch(Exception e){
            return written?"Written; scan again to verify.":attempted?"Write interrupted or failed. Read the tag before retrying.":"Unable to write tag.";
        }
    }
}
