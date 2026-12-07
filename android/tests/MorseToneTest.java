package local.pea.preview;
import java.util.Arrays;
import java.util.Random;
public final class MorseToneTest {
    static void check(boolean b,String msg){if(!b)throw new AssertionError(msg);}
    static void feed(MorseTone.Detector d,short[] pcm,long[] time,int frames){
        for(int i=0;i<frames;i++){d.sample(pcm,time[0]);time[0]+=40;}
    }
    public static void main(String[] args){
        short[] pcm=new short[MorseTone.BLOCK];
        MorseTone.fill(pcm,pcm.length,0,pcm.length,true);
        check(pcm[0]==0&&pcm[pcm.length-1]==0,"Smooth edges");
        for(short x:pcm)check(Math.abs(x)<=1967,"Bounded PCM amplitude");
        MorseTone.fill(pcm,pcm.length,1000,14400,true);
        check(MorseTone.amplitude(pcm,20000)>.05,"20 kHz tone");
        check(MorseTone.amplitude(pcm,19750)<.0001,"Narrow spectrum");
        Random random=new Random(54321);
        MorseTone.Detector detector=new MorseTone.Detector();
        long[] time={0};
        for(int i=0;i<30;i++){
            for(int j=0;j<pcm.length;j++)pcm[j]=(short)(100*random.nextGaussian()+4000*Math.sin(2*Math.PI*1000*j/48000));
            feed(detector,pcm,time,1);
        }
        check(!detector.signal,"No audible tone false positive");
        for(int p:MorseCode.encode("SOS CIAO 123")){
            int blocks=(int)Math.round(Math.abs(p)*300/40.0);
            for(int i=0;i<blocks;i++){
                for(int j=0;j<pcm.length;j++)pcm[j]=(short)(20*random.nextGaussian()+2000*Math.sin(2*Math.PI*1800*j/48000)+(p>0?24*Math.sin(2*Math.PI*20000*j/48000):0));
                feed(detector,pcm,time,1);
            }
        }
        Arrays.fill(pcm,(short)0);feed(detector,pcm,time,70);
        check(detector.decoder.value().equals("SOS CIAO 123"),"Round trip: "+detector.decoder.value());
        for(int hz:new int[]{18000,19000,20000}){
            MorseTone.Detector rx=new MorseTone.Detector(hz);long[] clock={0};
            int[] pulses=MorseCode.encode("HELLO");
            for(int k=-1;k<=pulses.length;k++){
                int length=k<0?35:k==pulses.length?70:(int)Math.round(Math.abs(pulses[k])*300/40.0);
                boolean high=k>=0&&k<pulses.length&&pulses[k]>0;
                for(int i=0;i<length;i++){
                    for(int j=0;j<pcm.length;j++){
                        double t=(clock[0]*48+j)/48000.0;
                        pcm[j]=(short)(160*random.nextGaussian()+9000*Math.sin(2*Math.PI*880*t)+3500*Math.sin(2*Math.PI*3310*t)+180*Math.sin(2*Math.PI*(hz+250)*t)+(high?130*Math.sin(2*Math.PI*(hz+15)*t):0));
                    }
                    feed(rx,pcm,clock,1);
                }
            }
            check(rx.decoder.value().equals("HELLO"),"Noisy "+hz+" Hz: "+rx.decoder.value());
        }
        System.out.println("PASS: bounded tapered 20 kHz PCM, frequency discrimination and low-level noisy Morse decode");
    }
}
