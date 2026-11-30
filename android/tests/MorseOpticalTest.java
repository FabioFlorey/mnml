package local.pea.preview;
import java.util.Random;
public final class MorseOpticalTest {
    static void check(boolean b,String msg){if(!b)throw new AssertionError(msg);}
    static void run(boolean whole){
        MorseOptical rx=new MorseOptical();Random random=new Random(13);
        double[] tiles=new double[MorseOptical.N];long time=0;
        int[] p=MorseCode.encode("SOS CIAO 123");
        for(int k=-1;k<=p.length;k++){
            int length=k<0?35:k==p.length?85:Math.abs(p[k])*9;
            boolean high=k>=0&&k<p.length&&p[k]>0;
            for(int j=0;j<length;j++,time+=33){
                for(int i=0;i<tiles.length;i++){
                    double ambient=75+(i%12)*11+(i/12)*4+5*Math.sin(time/7000.0)+.7*random.nextGaussian();
                    // Saturated static light elsewhere in the room.
                    if(i==0||i==1)ambient=250;
                    tiles[i]=Math.min(255,ambient+(high&&(whole||i==53||i==54)?(whole?19:11):0));
                }
                rx.sample(tiles,time);
            }
        }
        check(rx.decoder.value().equals("SOS CIAO 123"),(whole?"Global":"Local")+" illuminated scene: "+rx.decoder.value());
    }
    public static void main(String[] args){
        run(false);run(true);
        MorseOptical rx=new MorseOptical();double[] tiles=new double[MorseOptical.N];java.util.Arrays.fill(tiles,130);
        for(int i=0;i<50;i++)rx.sample(tiles,i*33L);
        java.util.Arrays.fill(tiles,175);
        for(int i=50;i<180;i++)rx.sample(tiles,i*33L);
        check(!rx.signal&&rx.decoder.value().isEmpty(),"Sustained ambient step is rejected");
        System.out.println("PASS: localized and whole-scene pulses in bright backgrounds, noise and exposure drift; sustained lamp rejected");
    }
}
