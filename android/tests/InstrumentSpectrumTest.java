package local.pea.preview;
public final class InstrumentSpectrumTest {
    private static void check(boolean ok,String message){if(!ok)throw new AssertionError(message);}
    public static void main(String[] args){
        short[] pcm=new short[InstrumentSpectrum.SIZE];
        check(Double.isNaN(InstrumentSpectrum.analyze(pcm).peakHz),"silence has no peak");
        for(double hz:new double[]{110,440,1000,3100}){
            for(int i=0;i<pcm.length;i++)pcm[i]=(short)(16384*Math.sin(2*Math.PI*hz*i/InstrumentSpectrum.RATE));
            InstrumentSpectrum.Result r=InstrumentSpectrum.analyze(pcm);
            check(Math.abs(r.peakHz-hz)<2,"frequency "+hz+" -> "+r.peakHz);
            check(r.bands.length==72,"band count");
            check(r.peakDb>-8&&r.peakDb< -5,"amplitude "+r.peakDb);
            for(double band:r.bands)check(Double.isFinite(band),"finite bands");
        }
        check(Math.abs(InstrumentSpectrum.edge(72)-8000)<1e-7,"Nyquist");
        System.out.println("PASS: spectrum silence, 110/440/1000/3100 Hz tones, amplitude and bands");
    }
}
