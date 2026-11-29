package local.pea.preview;

import java.util.ArrayDeque;

/** Timestamped three-axis sinusoidal regression; µT RMS, not current in amps. */
final class MagneticAC {
    private final ArrayDeque<double[]> samples=new ArrayDeque<>();
    private long first=-1,last=-1;
    private boolean saturated;
    static final class Result {
        double rate=Double.NaN,at50=Double.NaN,at60=Double.NaN;
        String state="Collecting magnetic samples";
    }
    void clear(){samples.clear();first=last=-1;saturated=false;}
    void add(long timestamp,float[] v,double range){
        if(v.length<3||timestamp<=last)return;
        for(int i=0;i<3;i++)if(!Float.isFinite(v[i])||range>0&&Math.abs(v[i])>=range*.98){clear();saturated=true;return;}
        saturated=false;
        if(first<0)first=timestamp;
        if(last>=0&&timestamp-last>100000000L){clear();first=timestamp;}
        last=timestamp;samples.addLast(new double[]{(timestamp-first)/1e9,v[0],v[1],v[2]});
        double end=samples.peekLast()[0];
        while(samples.size()>600||end-samples.peekFirst()[0]>2.0)samples.removeFirst();
    }
    Result read(long now){
        Result r=new Result();
        if(saturated){r.state="Magnetometer saturated";return r;}
        if(samples.size()<2||now-last>500000000L)return r;
        double span=samples.peekLast()[0]-samples.peekFirst()[0];
        if(span<=0)return r;
        r.rate=(samples.size()-1)/span;
        if(span<1.5)return r;
        double gap=0,previous=Double.NaN;
        for(double[] row:samples){if(Double.isFinite(previous))gap=Math.max(gap,row[0]-previous);previous=row[0];}
        // Conservative bandwidth gate; no interpolation of missing samples.
        if(r.rate>=125&&gap<.010)r.at50=amplitude(50,span);
        if(r.rate>=150&&gap<1.0/120)r.at60=amplitude(60,span);
        r.state=Double.isFinite(r.at50)||Double.isFinite(r.at60)?"Live":"Insufficient magnetic sampling rate";
        return r;
    }
    private double amplitude(double hz,double span){
        // Fit DC offset and linear drift with sine/cosine, directly at the
        // actual event times, for all three axes. No magnitude rectification.
        double[][] a=new double[4][7];
        double t0=samples.peekFirst()[0];
        for(double[] row:samples){
            double t=row[0]-t0,phase=2*Math.PI*hz*t;
            double[] x={1,t/span-.5,Math.sin(phase),Math.cos(phase)};
            for(int i=0;i<4;i++){
                for(int j=0;j<4;j++)a[i][j]+=x[i]*x[j];
                for(int k=0;k<3;k++)a[i][k+4]+=x[i]*row[k+1];
            }
        }
        for(int j=0;j<4;j++){
            int p=j;for(int i=j+1;i<4;i++)if(Math.abs(a[i][j])>Math.abs(a[p][j]))p=i;
            double[] tmp=a[p];a[p]=a[j];a[j]=tmp;
            double d=a[j][j];if(Math.abs(d)<1e-8)return Double.NaN;
            for(int k=j;k<7;k++)a[j][k]/=d;
            for(int i=0;i<4;i++)if(i!=j){double v=a[i][j];for(int k=j;k<7;k++)a[i][k]-=v*a[j][k];}
        }
        double power=0;
        for(int k=4;k<7;k++)power+=a[2][k]*a[2][k]+a[3][k]*a[3][k];
        return Math.sqrt(power/2);
    }
}
