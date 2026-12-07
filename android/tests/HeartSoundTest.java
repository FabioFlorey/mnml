package local.pea.preview;
public final class HeartSoundTest {
    static void check(boolean b,String m){if(!b)throw new AssertionError(m);}
    static AcousticMeasurements.Update capture(double frequency,int amplitude){
        HeartSound s=new HeartSound();short[] b=new short[4800];AcousticMeasurements.Update u=null;
        for(int p=0;p<330;p++){
            for(int i=0;i<b.length;i++)b[i]=(short)Math.round(amplitude*Math.sin(2*Math.PI*frequency*(p*b.length+i)/HeartSound.RATE));
            u=s.feed(b,b.length);
            if(p<329)check(!u.done,"No early completion");
        }
        check(u.done&&u.duration==30&&u.pcm.length==480000&&u.sampleRate==8000&&u.trace.length==600,"Bounded PCM and envelope");
        check(u.times[0]==.025&&Math.abs(u.times[599]-29.975)<1e-10,"Envelope time");
        check(s.feed(b,b.length)==null,"No duplicate completion");s.clear();
        return u;
    }
    static double rms(AcousticMeasurements.Update u){
        double e=0;for(int i=0;i<u.pcm.length;i+=2){
            short n=(short)((u.pcm[i]&255)|(u.pcm[i+1]<<8));e+=(double)n*n;
        }return Math.sqrt(e/(u.pcm.length/2));
    }
    public static void main(String[] args){
        AcousticMeasurements.Update pass=capture(80,10000),stop=capture(3000,10000),low=capture(2,10000),silent=capture(80,0);
        check(rms(pass)>6500&&rms(pass)<7300,"Heart-sound passband "+rms(pass));
        check(rms(stop)<rms(pass)*.002,"Antialias attenuation "+rms(stop));
        check(rms(low)<rms(pass)*.02,"Low frequency attenuation");
        check("Weak acoustic signal".equals(silent.state),"Silence status");
        check(Double.isNaN(pass.pitch),"No invented pitch");
        HeartSound early=new HeartSound();
        check(early.finish().pcm==null,"Incomplete capture no result");
        System.out.println("PASS: 48 kHz input, 8 kHz bounded playback PCM, 20–500 Hz filter, envelope, settling, silence and cancellation");
    }
}
