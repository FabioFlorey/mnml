package local.pea.preview;

import java.util.Arrays;

/** Independent phonocardiogram recorder. No inferred valve events or rate.
 *  Native input 48 kHz mono; bounded 8 kHz filtered listening audio. */
final class HeartSound implements AcousticMeasurements.Session {
    static final int RATE=48000,OUTPUT=8000,SECONDS=30,SETTLE=3;
    private static final int DECIMATION=RATE/OUTPUT,BIN=OUTPUT/20;
    private final short[] pcm=new short[OUTPUT*SECONDS];
    private final double[] envelope=new double[SECONDS*20];
    private final Biquad hp=new Biquad(20,true),lp1=new Biquad(500,false),lp2=new Biquad(500,false),analysis=new Biquad(250,false);
    private int inputCount,at,bins,binCount,clipped;
    private double energy,totalEnergy;
    private boolean ended;
    private static final class Biquad {
        final double b0,b1,b2,a1,a2;
        double z1,z2;
        Biquad(double hz,boolean high){
            double w=2*Math.PI*hz/RATE,c=Math.cos(w),alpha=Math.sin(w)/Math.sqrt(2),d=1+alpha;
            b0=(high?(1+c):(1-c))/(2*d);b1=(high?-2:2)*b0;b2=b0;a1=-2*c/d;a2=(1-alpha)/d;
        }
        double step(double x){double y=b0*x+z1;z1=b1*x-a1*y+z2;z2=b2*x-a2*y;return y;}
        void clear(){z1=z2=0;}
    }
    @Override public AcousticMeasurements.Update feed(short[] input,int n){
        if(ended)return null;
        for(int i=0;i<n&&!ended;i++){
            int v=input[i];inputCount++;
            double y=lp2.step(lp1.step(hp.step(v/32768.0))),a=analysis.step(y);
            if(inputCount<=SETTLE*RATE)continue;
            if(Math.abs(v)>=32760)clipped++;
            if((inputCount-SETTLE*RATE)%DECIMATION!=0)continue;
            pcm[at++]=(short)Math.round(Math.max(-32768,Math.min(32767,y*32768)));
            energy+=a*a;totalEnergy+=y*y;
            if(++binCount==BIN){envelope[bins++]=Math.sqrt(energy/BIN);binCount=0;energy=0;}
            if(at==pcm.length)return finish();
        }
        AcousticMeasurements.Update u=new AcousticMeasurements.Update(inputCount<=SETTLE*RATE?"Settling":"Recording");
        u.progress=Math.min(1,at/(double)pcm.length);return u;
    }
    @Override public AcousticMeasurements.Update finish(){
        ended=true;
        AcousticMeasurements.Update u=new AcousticMeasurements.Update("Heart sounds recorded");u.done=true;
        if(at<OUTPUT*5||bins<1){u.state="Insufficient recording";return u;}
        u.duration=at/(double)OUTPUT;u.progress=1;u.sampleRate=OUTPUT;
        u.pcm=new byte[at*2];
        for(int i=0;i<at;i++){u.pcm[2*i]=(byte)pcm[i];u.pcm[2*i+1]=(byte)(pcm[i]>>8);}
        u.times=new double[bins];u.trace=Arrays.copyOf(envelope,bins);
        for(int i=0;i<bins;i++)u.times[i]=(i+.5)/20.0;
        if(clipped>at*DECIMATION*.01)u.state="Clipping detected";
        else if(totalEnergy/at<1e-10)u.state="Weak acoustic signal";
        return u;
    }
    @Override public void clear(){
        Arrays.fill(pcm,(short)0);Arrays.fill(envelope,0);hp.clear();lp1.clear();lp2.clear();analysis.clear();
        inputCount=at=bins=binCount=clipped=0;energy=totalEnergy=0;ended=true;
    }
}
