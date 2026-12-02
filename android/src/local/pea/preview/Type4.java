package local.pea.preview;

import java.util.Arrays;

/** Read-only NFC Forum Type 4 NDEF file. No arbitrary APDU replay or writes. */
final class Type4 {
    static final String AID = "D2760000850101";
    static final String MESH_AID="F06D6E6D6C4D45534801";
    private static final byte[] MESH_APP={(byte)0xF0,0x6d,0x6e,0x6d,0x6c,0x4d,0x45,0x53,0x48,1};
    private static final byte[] APP = {(byte)0xD2,0x76,0,0,(byte)0x85,1,1};
    private static final byte[] CC = {0,15,0x20,0,(byte)0xFF,0,(byte)0xFF,4,6,(byte)0xE1,4,8,2,0,(byte)0xFF};
    private final byte[] file,application;
    private boolean selected;
    private int selectedFile;

    Type4(byte[] ndef) {this(ndef,false);}
    Type4(byte[] ndef,boolean mesh) {
        application=mesh?MESH_APP:APP;
        if (ndef.length==0 || ndef.length>2048) throw new IllegalArgumentException("Invalid NDEF size");
        file = new byte[ndef.length+2];
        file[0]=(byte)(ndef.length>>>8); file[1]=(byte)ndef.length;
        System.arraycopy(ndef,0,file,2,ndef.length);
    }
    void reset() { selected=false; selectedFile=0; }
    private static byte[] status(int sw) { return new byte[]{(byte)(sw>>>8),(byte)sw}; }
    byte[] command(byte[] apdu) {
        if (apdu==null || apdu.length<4) return status(0x6700);
        if (apdu[0]!=0) return status(0x6E00);
        int ins=apdu[1]&255, p1=apdu[2]&255, p2=apdu[3]&255;
        if (ins==0xA4) {
            if (apdu.length<5) return status(0x6700);
            int n=apdu[4]&255;
            if (apdu.length!=5+n && apdu.length!=6+n) return status(0x6700);
            if (apdu.length==6+n && apdu[5+n]!=0) return status(0x6700);
            byte[] data=Arrays.copyOfRange(apdu,5,5+n);
            if (p1==4) {
                reset();
                if (p2!=0 && p2!=12) return status(0x6A86);
                if (!Arrays.equals(data,application)) return status(0x6A82);
                selected=true; return status(0x9000);
            }
            if (!selected) return status(0x6985);
            selectedFile=0;
            if (p1!=0 || (p2!=0 && p2!=12) || n!=2) return status(0x6A86);
            int f=(data[0]&255)*256+(data[1]&255);
            if (f!=0xE103 && f!=0xE104) return status(0x6A82);
            selectedFile=f; return status(0x9000);
        }
        if (ins!=0xB0) return status(0x6D00);
        if (apdu.length!=5) return status(0x6700);
        if (!selected || selectedFile==0) return status(0x6985);
        if ((p1&128)!=0) return status(0x6A86);
        byte[] source=selectedFile==0xE103?CC:file;
        int offset=p1*256+p2, count=apdu[4]&255;
        if (count==0) count=256;
        if (offset>source.length || count>source.length-offset) return status(0x6B00);
        byte[] out=Arrays.copyOfRange(source,offset,offset+count+2);
        // copyOfRange may extend the source: overwrite trailing bytes with status.
        out[count]=(byte)0x90; out[count+1]=0;
        return out;
    }
}
