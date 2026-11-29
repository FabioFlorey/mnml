package local.pea.preview;
import java.util.Arrays;
public final class MorseCodeTest {
    static void check(boolean ok,String message){if(!ok)throw new AssertionError(message);}
    public static void main(String[] args){
        check(Arrays.equals(MorseCode.encode("SOS"),new int[]{1,-1,1,-1,1,-3,3,-1,3,-1,3,-3,1,-1,1,-1,1}),"SOS");
        for(String text:new String[]{"SOS","HELLO WORLD","CIAO 123","È già qui?","A/B-9 @TEST",MorseCode.ALPHABET}){
            MorseCode.Decoder d=new MorseCode.Decoder();long now=0;d.sample(false,now);now+=300;
            int k=0;
            for(int p:MorseCode.encode(text)){
                d.sample(p>0,now);
                long duration=Math.abs(p)*MorseCode.UNIT+(k++%3-1)*40;
                for(long i=50;i<duration;i+=50)d.sample(p>0,now+i);
                now+=duration;
            }
            d.sample(false,now);d.sample(false,now+2400);
            check(d.value().equals(MorseCode.normalize(text)),"Round trip: "+text+" -> "+d.value());
        }
        try{MorseCode.encode("你好");throw new AssertionError("Unsupported text");}catch(IllegalArgumentException expected){}
        try{MorseCode.encode("0".repeat(80));throw new AssertionError("Duration cap");}catch(IllegalArgumentException expected){}
        System.out.println("PASS: standard optical Morse timing, tolerant decode, alphabet and punctuation, accented letters and bounds");
    }
}
