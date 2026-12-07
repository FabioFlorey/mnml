package local.pea.preview;

import java.text.Normalizer;
import java.util.*;

final class MorseCode {
    static final int UNIT=300, MAX_TEXT=80, MAX_UNITS=600;
    static final String ALPHABET="ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.,?!/-@";
    static final String[] CODES={".-","-...","-.-.","-..",".","..-.","--.","....","..",".---","-.-",".-..","--","-.","---",".--.","--.-",".-.","...","-","..-","...-",".--","-..-","-.--","--..","-----",".----","..---","...--","....-",".....","-....","--...","---..","----.",".-.-.-","--..--","..--..","-.-.--","-..-.","-....-",".--.-."};
    static String normalize(String text){
        if(text==null||text.length()>MAX_TEXT*2)throw new IllegalArgumentException();
        String s=Normalizer.normalize(text,Normalizer.Form.NFD).replaceAll("\\p{M}","").toUpperCase(Locale.ROOT).trim().replaceAll("\\s+"," ");
        if(s.isEmpty()||s.length()>MAX_TEXT)throw new IllegalArgumentException();
        for(char c:s.toCharArray())if(c!=' '&&ALPHABET.indexOf(c)<0)throw new IllegalArgumentException();
        return s;
    }
    static int[] encode(String text){
        String s=normalize(text);ArrayList<Integer> pulses=new ArrayList<>();int gap=0,total=0;
        for(char c:s.toCharArray()){
            if(c==' '){gap=7;continue;}
            if(gap>0)pulses.add(-gap);
            String code=CODES[ALPHABET.indexOf(c)];
            for(int i=0;i<code.length();i++){if(i>0)pulses.add(-1);pulses.add(code.charAt(i)=='.'?1:3);}
            gap=3;
        }
        for(int p:pulses)total+=Math.abs(p);
        if(total>MAX_UNITS)throw new IllegalArgumentException();
        return pulses.stream().mapToInt(Integer::intValue).toArray();
    }
    // Standard 1/3/7 timing with tolerant boundaries, using monotonic ms.
    static final class Decoder {
        final StringBuilder text=new StringBuilder(),letter=new StringBuilder();
        boolean high=false,wordGap=false;long edge=-1;
        void flush(){
            if(letter.length()==0)return;
            String code=letter.toString();int i=Arrays.asList(CODES).indexOf(code);
            if(text.length()<2048)text.append(i<0?'�':ALPHABET.charAt(i));
            letter.setLength(0);wordGap=false;
        }
        void sample(boolean next,long now){
            if(edge<0){edge=now;high=next;return;}
            long elapsed=now-edge;
            if(next!=high){
                if(high){
                    if(elapsed>=UNIT*.45&&elapsed<=UNIT*4.5){
                        if(letter.length()<8)letter.append(elapsed<UNIT*2?'.':'-');
                    }else if(elapsed>UNIT*4.5){letter.setLength(0);}
                }else{silence(elapsed);}
                high=next;edge=now;
            }else if(!high)silence(elapsed);
        }
        void silence(long elapsed){
            if(elapsed>=UNIT*2.35)flush();
            if(elapsed>=UNIT*6&&text.length()>0&&!wordGap){
                if(text.length()<2048)text.append(' ');wordGap=true;
            }
        }
        String value(){return text.toString().trim();}
    }
}
