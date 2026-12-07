package local.pea.preview;
import java.util.HexFormat;
import java.util.Arrays;

public final class Type4Test {
    static byte[] hex(String s){return HexFormat.of().parseHex(s);}
    static void expect(Type4 t,String cmd,String response){
        byte[] actual=t.command(hex(cmd));
        if(!Arrays.equals(actual,hex(response)))throw new AssertionError(cmd+" -> "+HexFormat.of().formatHex(actual)+" expected "+response);
    }
    public static void main(String[] args) {
        Type4 t=new Type4(hex("D101075402656E74657374"));
        expect(t,"00B0000002","6985");
        expect(t,"00A4040007D276000085010100","9000");
        expect(t,"00A4000C02E103","9000");
        expect(t,"00B000000F","000F2000FF00FF0406E104080200FF9000");
        expect(t,"00A4000C02E104","9000");
        expect(t,"00B0000002","000B9000");
        expect(t,"00B000020B","D101075402656E746573749000");
        expect(t,"00D60000020000","6D00");
        expect(t,"00B0000D01","6B00");
        expect(t,"00A4040007D2760000850102","6A82");
        expect(t,"00B0000002","6985");
        expect(t,"00A4040007D2760000850101","9000");
        t.reset(); expect(t,"00B0000002","6985");
        Type4 mesh=new Type4(hex("D101075402656E74657374"),true);
        expect(mesh,"00A4040007D276000085010100","6A82");
        expect(mesh,"00A404000AF06D6E6D6C4D4553480100","9000");
        expect(mesh,"00A4000C02E104","9000");
        expect(mesh,"00B0000002","000B9000");
        expect(mesh,"00B000020B","D101075402656E746573749000");
        expect(t,"00A404000AF06D6E6D6C4D4553480100","6A82");
        System.out.println("PASS: separate mnml pairing AID and ordinary NDEF routing");
        System.out.println("PASS: Type 4 selection, CC, NDEF reads, bounds, write rejection, reset");
    }
}
