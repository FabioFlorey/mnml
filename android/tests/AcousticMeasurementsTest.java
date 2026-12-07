package local.pea.preview;
public final class AcousticMeasurementsTest {
    static void check(boolean ok,String message){if(!ok)throw new AssertionError(message);}
    public static void main(String[] args){
        for(double f:new double[]{72,110,184,220,440}){
            short[] frame=new short[800];for(int i=0;i<frame.length;i++)frame[i]=(short)(12000*Math.sin(i*2*Math.PI*f/16000)+3000*Math.sin(i*4*Math.PI*f/16000));
            check(Math.abs(AcousticMeasurements.pitch(frame)-f)<2,"Pitch "+f+" "+AcousticMeasurements.pitch(frame));
        }
        for(double target:new double[]{.4,.68,1.3,2.4}){
            double[] e=new double[500];java.util.Random r=new java.util.Random(3);
            for(int i=0;i<e.length;i++)e[i]=Math.pow(10,-6*i*.01/target)*(1+.12*r.nextGaussian())+1e-6;
            AcousticMeasurements.Decay result=AcousticMeasurements.decay(e,1e-6);
            check(Math.abs(result.seconds-target)<target*.12,"Decay "+target+" "+result.seconds);
        }
        double[] bad=new double[100];java.util.Arrays.fill(bad,1);check(!Double.isFinite(AcousticMeasurements.decay(bad,.5).seconds),"Reject noisy decay");
        AcousticMeasurements.Voice v=new AcousticMeasurements.Voice();short[] buf=new short[1600];AcousticMeasurements.Update u=null;
        for(int block=0;block<40;block++){
            for(int i=0;i<buf.length;i++)buf[i]=block<10||block>=30?0:(short)(10000*Math.sin((block*1600+i)*2*Math.PI*184/16000));
            u=v.feed(buf,buf.length);if(u!=null&&u.done)break;
        }
        check(u!=null&&u.done&&Math.abs(u.duration-2)<.1&&Math.abs(u.pitch-184)<2,"Voice duration/pitch "+(u==null?"null":u.duration+" "+u.pitch));
        AcousticMeasurements.Pitch live=new AcousticMeasurements.Pitch();
        short[] frame=new short[1600];for(int i=0;i<frame.length;i++)frame[i]=(short)(12000*Math.sin(i*2*Math.PI*184/16000));
        AcousticMeasurements.Update pitch=live.feed(frame,frame.length);
        check(Math.abs(pitch.pitch-184)<2&&!pitch.done,"Live pitch");
        java.util.Arrays.fill(frame,(short)0);
        check(!Double.isFinite(live.feed(frame,frame.length).pitch),"Silence clears live pitch");
        java.util.Arrays.fill(frame,Short.MAX_VALUE);
        check(!Double.isFinite(live.feed(frame,frame.length).pitch),"Clipping clears live pitch");
        live.clear();check(live.finish().done,"Explicit pitch stop");
        System.out.println("PASS: synthetic YIN, voice duration, noise-tail-corrected decay and rejection");
    }
}
