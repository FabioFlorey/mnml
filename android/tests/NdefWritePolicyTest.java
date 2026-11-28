package local.pea.preview;

public final class NdefWritePolicyTest {
    private static void expect(String expected,String actual){
        if(!java.util.Objects.equals(expected,actual))throw new AssertionError(actual+" != "+expected);
    }
    public static void main(String[] args){
        expect(null,NdefWritePolicy.check(true,144,20,false,false));
        expect("Tag is read-only.",NdefWritePolicy.check(false,144,20,false,true));
        expect("Message needs 145 bytes; tag has 144 bytes.",NdefWritePolicy.check(true,144,145,false,true));
        expect("Tag contains data. Enable Replace existing message to overwrite it.",NdefWritePolicy.check(true,144,20,true,false));
        expect(null,NdefWritePolicy.check(true,144,144,true,true));
        System.out.println("PASS: NDEF writing capacity, writability and explicit overwrite");
    }
}
