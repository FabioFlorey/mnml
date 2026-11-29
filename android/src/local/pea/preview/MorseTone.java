package local.pea.preview;

/** Pure PCM/measurement code; no audio device or persistence. */
final class MorseTone {
    static final int RATE=48000, HZ=20000, BLOCK=1920, RAMP=720;
    static final double PEAK=.06;
    private static final double[] WINDOW=new double[BLOCK];
    static{for(int i=0;i<BLOCK;i++)WINDOW[i]=.5-.5*Math.cos(2*Math.PI*i/(BLOCK-1));}
    static void fill(short[] out,int n,int offset,int duration,boolean on){
        for(int i=0;i<n;i++){
            int t=offset+i;
            double f=Math.min(1,Math.min(t,duration-1-t)/(double)RAMP);
            double envelope=.5-.5*Math.cos(Math.PI*Math.max(0,f));
            out[i]=on?(short)Math.round(32767*PEAK*envelope*Math.sin(2*Math.PI*HZ*t/RATE)):0;
        }
    }
    static double amplitude(short[] pcm,int hz){
        double coeff=2*Math.cos(2*Math.PI*hz/RATE),a=0,b=0;
        for(int i=0;i<BLOCK;i++){double s=pcm[i]*WINDOW[i]+coeff*a-b;b=a;a=s;}
        return Math.sqrt(Math.max(0,a*a+b*b-coeff*a*b))*4/(BLOCK*32768.0);
    }
    static final class Detector {
        final MorseCode.Decoder decoder=new MorseCode.Decoder();
        double floor=0,level=0;
        boolean signal=false,candidate=false;
        int blocks=0,count=0;
        long candidateAt;
        void sample(short[] pcm,long now){
            double target=Math.max(amplitude(pcm,HZ),Math.max(amplitude(pcm,HZ-25),amplitude(pcm,HZ+25)));
            double noise=Math.max(amplitude(pcm,HZ-250),amplitude(pcm,HZ+250));
            level=target;
            if(blocks++<20){floor=.85*floor+.15*target;return;}
            double threshold=Math.max(.00010,Math.max(floor*(signal?1.8:2.7),noise*(signal?2:4)));
            boolean high=target>threshold;
            if(candidate!=high){candidate=high;candidateAt=now;count=1;}else count++;
            if(candidate!=signal&&count>=2){signal=candidate;decoder.sample(signal,candidateAt);}
            else if(candidate==signal)decoder.sample(signal,now);
            if(!candidate&&!signal)floor=.98*floor+.02*target;
        }
    }
}
