package local.pea.preview;

public final class NfcIdentityTest {
    private static void equal(Object actual,Object expected){
        if(!expected.equals(actual))throw new AssertionError(actual+" != "+expected);
    }
    public static void main(String[] args){
        equal(NfcIdentity.typeA(8,false,false,false),"NFC-A (MIFARE Classic 1K-compatible)");
        equal(NfcIdentity.typeA(24,false,false,false),"NFC-A (MIFARE Classic 4K-compatible)");
        equal(NfcIdentity.typeA(9,false,false,false),"NFC-A (MIFARE Mini-compatible)");
        equal(NfcIdentity.typeA(0,false,false,false),"NFC-A (Type 2 / compatible candidate)");
        equal(NfcIdentity.typeA(32,true,false,false),"ISO-DEP (NFC-A)");
        equal(NfcIdentity.typeA(8,false,true,false),"MIFARE Classic");
        equal(NfcIdentity.typeA(0,false,false,true),"MIFARE Ultralight / compatible");
        equal(NfcIdentity.typeA(255,false,false,false),"NFC-A");
        byte[] uid={(byte)0xFF,1,2,3};
        equal(NfcIdentity.decimal(uid,false),"4278256131");
        equal(NfcIdentity.decimal(uid,true),"50463231");
        equal(uid[0],(byte)0xFF);
        equal(NfcIdentity.decimal(new byte[]{0},false),"0");
        equal(NfcIdentity.decimal(new byte[0],false),"Unavailable");
        equal(NfcIdentity.decimal(new byte[]{-1,-1,-1,-1,-1,-1,-1,-1},false),"18446744073709551615");
        System.out.println("PASS: NFC technology hints, unsigned decimal UID, byte order, empty and wide identifiers");
    }
}
