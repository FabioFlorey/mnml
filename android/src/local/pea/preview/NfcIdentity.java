package local.pea.preview;

import java.math.BigInteger;

/** Read-only interpretation of the discovery information returned by Android.
 * SAK is a compatibility hint, not proof of a particular IC or credential. */
final class NfcIdentity {
    private NfcIdentity(){}
    static String typeA(int sak,boolean isoDep,boolean classic,boolean ultralight){
        if(classic)return "MIFARE Classic";
        if(ultralight)return "MIFARE Ultralight / compatible";
        if(isoDep)return "ISO-DEP (NFC-A)";
        switch(sak&255){
            case 0x08:return "NFC-A (MIFARE Classic 1K-compatible)";
            case 0x18:return "NFC-A (MIFARE Classic 4K-compatible)";
            case 0x09:return "NFC-A (MIFARE Mini-compatible)";
            case 0x00:return "NFC-A (Type 2 / compatible candidate)";
            default:return "NFC-A";
        }
    }
    static String decimal(byte[] uid,boolean reverse){
        if(uid==null||uid.length==0)return "Unavailable";
        byte[] v=uid.clone();
        if(reverse)for(int i=0,j=v.length-1;i<j;i++,j--){byte x=v[i];v[i]=v[j];v[j]=x;}
        return new BigInteger(1,v).toString();
    }
    static String identifierDetails(byte[] uid){
        return "Identifier length: "+(uid==null?0:uid.length)+" bytes\n"+
            "Decimal (reported byte order): "+decimal(uid,false)+"\n"+
            "Decimal (reversed byte order): "+decimal(uid,true)+"\n";
    }
}
