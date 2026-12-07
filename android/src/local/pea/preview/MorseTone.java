package local.pea.preview;

/** Pure PCM/measurement code; no audio device or persistence. */
final class MorseTone {
    static final int RATE=48000, HZ=20000, BLOCK=1920, RAMP=720;
    static final double PEAK=.06;
    private static final double[] WINDOW=new double[BLOCK];
    static{for(int i=0;i<BLOCK;i++)WINDOW[i]=.5-.5*Math.cos(2*Math.PI*i/(BLOCK-1));}
    static boolean validHz(int hz){return hz==18000||hz==19000||hz==20000;}
    static void fill(short[] out,int n,int offset,int duration,boolean on){fill(out,n,offset,duration,on,HZ);}
    static void fill(short[] out,int n,int offset,int duration,boolean on,int hz){
        for(int i=0;i<n;i++){
            int t=offset+i;
            double f=Math.min(1,Math.min(t,duration-1-t)/(double)RAMP);
            double envelope=.5-.5*Math.cos(Math.PI*Math.max(0,f));
            out[i]=on?(short)Math.round(32767*PEAK*envelope*Math.sin(2*Math.PI*hz*t/RATE)):0;
        }
    }
    static double amplitude(short[] pcm,int hz){
        double coeff=2*Math.cos(2*Math.PI*hz/RATE),a=0,b=0;
        for(int i=0;i<BLOCK;i++){double s=pcm[i]*WINDOW[i]+coeff*a-b;b=a;a=s;}
        return Math.sqrt(Math.max(0,a*a+b*b-coeff*a*b))*4/(BLOCK*32768.0);
    }
    static final class Detector {
        final MorseCode.Decoder decoder=new MorseCode.Decoder();
        final int hz;
        final double[] reference=new double[8],calibration=new double[20];
        double floor=0,level=0;
        boolean signal=false,candidate=false;
        int blocks=0,count=0;
        long candidateAt,highAt;
        Detector(){this(HZ);}
        Detector(int hz){if(!validHz(hz))throw new IllegalArgumentException();this.hz=hz;}
        void sample(short[] pcm,long now){
            double target=Math.max(amplitude(pcm,hz),Math.max(amplitude(pcm,hz-25),amplitude(pcm,hz+25)));
            int j=0;for(int f:new int[]{-500,-350,-225,-125,125,225,350,500})reference[j++]=amplitude(pcm,hz+f);
            java.util.Arrays.sort(reference);
            double noise=(reference[3]+reference[4])*.5;
            if(blocks<20){
                calibration[blocks++]=target;
                if(blocks==20){java.util.Arrays.sort(calibration);floor=calibration[5];}
                return;
            }
            blocks++;
            double threshold=Math.max(.000065,Math.max(floor*(signal?1.6:2.5),noise*(signal?2:3.8)));
            level=Math.min(1,target/(threshold*4));
            boolean high=target>threshold;
            if(candidate!=high){candidate=high;candidateAt=now;count=1;}else count++;
            if(candidate!=signal&&count>=2){
                signal=candidate;decoder.sample(signal,candidateAt);
                if(signal)highAt=candidateAt;
            }else if(candidate==signal)decoder.sample(signal,now);
            // Reject a stationary carrier rather than interpreting it as
            // an arbitrarily long dash. Relearn the local spectral floor.
            if(signal&&now-highAt>MorseCode.UNIT*4.5){
                decoder.sample(false,now);signal=candidate=false;count=0;floor=target;
            }
            if(!candidate&&!signal)floor+=(target<floor?.12:.025)*(target-floor);
        }
    }
}
