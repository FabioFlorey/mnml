package local.pea.preview;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** Bounded, in-memory acoustic estimators. Input is mono 16 kHz PCM. */
final class AcousticMeasurements {
    static final int RATE=16000,HOP=160,FRAME=800;
    static final class Update {
        String state;
        boolean done;
        int accepted;
        double duration=Double.NaN,pitch=Double.NaN,low=Double.NaN,high=Double.NaN;
        double[] times,trace,trace2;
        double progress=Double.NaN;
        byte[] pcm;int sampleRate;
        Update(String s){state=s;}
    }
    interface Session {Update feed(short[] input,int n);Update finish();void clear();}
    static double median(List<Double> values){
        if(values.isEmpty())return Double.NaN;
        double[] a=new double[values.size()];for(int i=0;i<a.length;i++)a[i]=values.get(i);
        Arrays.sort(a);return (a[(a.length-1)/2]+a[a.length/2])/2;
    }
    // YIN cumulative mean normalized difference, first reliable local
    // minimum rather than the largest FFT bin. Refine the chosen lag.
    static double pitch(short[] frame){
        if(frame.length!=FRAME)return Double.NaN;
        final int max=320,min=32,window=FRAME-max;
        double[] d=new double[max+1];double sum=0;
        for(int lag=1;lag<=max;lag++){
            double v=0;
            for(int i=0;i<window;i++){double diff=(double)frame[i]-frame[i+lag];v+=diff*diff;}
            sum+=v;d[lag]=sum>0?v*lag/sum:1;
        }
        int k=min;while(k<max&&d[k]>=.16)k++;
        if(k>=max&&d[k]>=.16)return Double.NaN;
        while(k<max&&d[k+1]<d[k])k++;
        double lag=k;
        if(k>min&&k<max){double denom=d[k-1]-2*d[k]+d[k+1];if(denom>1e-12)lag+=Math.max(-.5,Math.min(.5,.5*(d[k-1]-d[k+1])/denom));}
        return RATE/lag;
    }
    /** Live fundamental frequency without keeping a recording or a hold. */
    static final class Pitch implements Session {
        final short[] ring=new short[FRAME],frame=new short[FRAME];
        final ArrayList<Double> recent=new ArrayList<>(3);
        long samples;int at;
        @Override public Update feed(short[] input,int n){
            Update out=null;
            for(int i=0;i<n;i++){
                ring[at]=input[i];at=(at+1)%FRAME;samples++;
                if(samples<FRAME||samples%FRAME!=0)continue;
                double power=0;boolean clipped=false;
                for(int j=0;j<FRAME;j++){
                    short x=ring[(at+j)%FRAME];frame[j]=x;power+=(x/32768.0)*(x/32768.0)/FRAME;clipped|=Math.abs((int)x)>=32760;
                }
                double f=!clipped&&power>1e-5?pitch(frame):Double.NaN;
                if(Double.isFinite(f)&&f>=50&&f<=500){
                    if(!recent.isEmpty()&&Math.abs(Math.log(f/recent.get(recent.size()-1)))>.12)recent.clear();
                    recent.add(f);if(recent.size()>3)recent.remove(0);
                }else recent.clear();
                out=new Update(clipped?"Clipping detected":recent.size()<2?"Waiting for stable pitch":"Reading");
                if(recent.size()>=2)out.pitch=median(recent);
            }
            return out;
        }
        @Override public Update finish(){Update u=new Update("Stopped");u.done=true;return u;}
        @Override public void clear(){Arrays.fill(ring,(short)0);Arrays.fill(frame,(short)0);recent.clear();samples=0;at=0;}
    }
    static final class Voice implements Session {
        final short[] ring=new short[FRAME],frame=new short[FRAME];
        final ArrayList<Double> pitches=new ArrayList<>(),times=new ArrayList<>();
        long samples;int at,validRun,silentRun;double noise=0;boolean begun,ended;
        @Override public Update feed(short[] input,int n){
            if(ended)return null;
            Update update=null;
            for(int i=0;i<n&&!ended;i++){
                short v=input[i];ring[at]=v;at=(at+1)%FRAME;samples++;
                if(samples<=RATE){double x=v/32768.0;noise+=x*x/RATE;continue;}
                if(samples%HOP!=0)continue;
                double power=0;boolean clip=false;
                for(int j=0;j<FRAME;j++){short x=ring[(at+j)%FRAME];frame[j]=x;power+=(x/32768.0)*(x/32768.0)/FRAME;clip|=Math.abs((int)x)>=32760;}
                double f=!clip&&power>Math.max(1e-5,noise*6)?pitch(frame):Double.NaN;
                if(Double.isFinite(f)){validRun++;silentRun=0;}else{validRun=0;if(begun)silentRun++;}
                if(!begun&&validRun>=3){begun=true;}
                if(begun){pitches.add(f);times.add((samples-FRAME/2.0)/RATE);}
                if(begun&&silentRun>=60||samples>=RATE*120L){update=finish();break;}
            }
            if(update!=null)return update;
            return new Update(samples<=RATE?"Measuring ambient noise":begun?"Sustain vowel":"Ready for voice");
        }
        @Override public Update finish(){
            ended=true;Update u=new Update("Insufficient voiced signal");u.done=true;
            // Remove isolated octave errors, leaving genuine sustained changes.
            for(int i=1;i+1<pitches.size();i++){
                double a=pitches.get(i-1),b=pitches.get(i),c=pitches.get(i+1);
                if(Double.isFinite(a)&&Double.isFinite(b)&&Double.isFinite(c)&&Math.abs(Math.log(a/c))<.08){
                    double ratio=b/Math.sqrt(a*c);
                    if(Math.abs(ratio-2)<.15||Math.abs(ratio-.5)<.05)pitches.set(i,Double.NaN);
                }
            }
            ArrayList<Double> good=new ArrayList<>();
            for(double f:pitches)if(Double.isFinite(f))good.add(f);
            if(good.size()<50)return u;
            u.state="Measurement complete";u.duration=good.size()*HOP/(double)RATE;u.pitch=median(good);
            int end=pitches.size();while(end>0&&!Double.isFinite(pitches.get(end-1)))end--;
            int skip=Math.max(1,(end+2399)/2400),count=(end+skip-1)/skip;
            u.times=new double[count];u.trace=new double[count];
            for(int i=0;i<count;i++){
                int k=i*skip;u.times[i]=times.get(k)-times.get(0);
                double f=pitches.get(k);u.trace[i]=Double.isFinite(f)?1200*Math.log(f/u.pitch)/Math.log(2):Double.NaN;
            }
            return u;
        }
        @Override public void clear(){Arrays.fill(ring,(short)0);Arrays.fill(frame,(short)0);pitches.clear();times.clear();}
    }
    static final class Band {
        final double b0,b2,a1,a2;double x1,x2,y1,y2;
        Band(double hz){
            double w=2*Math.PI*hz/RATE,alpha=Math.sin(w)/(2*Math.sqrt(2)),a0=1+alpha;
            b0=alpha/a0;b2=-b0;a1=-2*Math.cos(w)/a0;a2=(1-alpha)/a0;
        }
        double sample(double x){double y=b0*x+b2*x2-a1*y1-a2*y2;x2=x1;x1=x;y2=y1;y1=y;return y;}
    }
    static final class Decay {
        double seconds=Double.NaN;
        double[] curve;
    }
    /** Energy bins are means over 10 ms after the impulse. Determine the
     * noise crossover, subtract measured background, and estimate the
     * remaining exponential energy using the tail slope before integration. */
    static Decay decay(double[] energy,double noise){
        Decay out=new Decay();int n=energy.length;if(n<20||noise<0||!Double.isFinite(noise))return out;
        noise=Math.max(noise,1e-12);double peak=Arrays.stream(energy).max().orElse(0);
        if(peak/noise<2000)return out; // >33 dB measured dynamic range
        int cutoff=n;
        for(int i=12;i+8<n;i++){
            double mean=0;for(int j=i;j<i+8;j++)mean+=energy[j]/8;
            if(mean<noise*2.5){cutoff=i;break;}
        }
        if(cutoff<15)return out;
        // Fit the unintegrated energy envelope in a range safely above noise.
        double sx=0,sy=0,sxx=0,sxy=0;int k=0;
        for(int i=1;i<cutoff;i++){
            double signal=energy[i]-noise;
            if(signal<=noise*4||signal>peak*.5)continue;
            double y=Math.log(signal),x=i*.01;sx+=x;sy+=y;sxx+=x*x;sxy+=x*y;k++;
        }
        double denom=k*sxx-sx*sx,rate=denom>0?(k*sxy-sx*sy)/denom:Double.NaN;
        if(k<8||!Double.isFinite(rate)||rate>=0)return out;
        double tailSignal=0;int tailCount=Math.min(5,cutoff);
        for(int i=cutoff-tailCount;i<cutoff;i++)tailSignal+=Math.max(0,energy[i]-noise)/tailCount;
        double tail=tailSignal/Math.max(.01,-rate*.01);
        double[] curve=new double[cutoff];double integrated=tail;
        for(int i=cutoff-1;i>=0;i--){integrated+=energy[i]-noise;curve[i]=Math.max(1e-20,integrated);}
        double zero=curve[0];for(int i=0;i<curve.length;i++)curve[i]=10*Math.log10(curve[i]/zero);
        sx=sy=sxx=sxy=0;double syy=0;int count=0;boolean reached=false;
        for(int i=0;i<cutoff;i++){
            double y=curve[i],x=i*.01;if(y<=-25)reached=true;
            if(y> -5||y< -25)continue;
            sx+=x;sy+=y;sxx+=x*x;sxy+=x*y;syy+=y*y;count++;
        }
        denom=count*sxx-sx*sx;double dy=count*syy-sy*sy,xy=count*sxy-sx*sy;
        if(!reached||count<10||denom<=0||dy<=0||xy*xy/(denom*dy)<.92)return out;
        double slope=xy/denom,seconds=-60/slope;
        if(!Double.isFinite(seconds)||seconds<.15||seconds>8)return out;
        out.seconds=seconds;out.curve=curve;return out;
    }
    static final class Room implements Session {
        final Band lowBand=new Band(500),highBand=new Band(1000);
        final ArrayList<Double> lowValues=new ArrayList<>(),highValues=new ArrayList<>(),lowEst=new ArrayList<>(),highEst=new ArrayList<>();
        double lowSum,highSum,power,peak,noiseLow,noiseHigh,noiseFull,lastPeak;
        int binSamples,ambientBins,quiet,attempts,totalBins;boolean capturing,clipped,overlap,ended;
        double[] lastLow,lastHigh;
        @Override public Update feed(short[] input,int n){
            if(ended)return null;Update out=null;
            for(int i=0;i<n&&!ended;i++){
                double x=input[i]/32768.0,a=lowBand.sample(x),b=highBand.sample(x);
                lowSum+=a*a;highSum+=b*b;power+=x*x;peak=Math.max(peak,Math.abs(x));clipped|=Math.abs((int)input[i])>=32760;binSamples++;
                if(binSamples<160)continue;
                double l=lowSum/binSamples,h=highSum/binSamples,p=power/binSamples;
                totalBins++;
                if(ambientBins<100){noiseLow+=l/100;noiseHigh+=h/100;noiseFull+=p/100;ambientBins++;out=new Update("Measuring ambient noise");}
                else if(!capturing){
                    if(peak>Math.max(.035,Math.sqrt(Math.max(noiseFull,1e-12))*8)&&p>Math.max(noiseFull*12,1e-5)){
                        capturing=true;overlap=clipped;quiet=0;lowValues.clear();highValues.clear();lowValues.add(l);highValues.add(h);lastPeak=peak;out=new Update("Measuring decay");
                    }else out=new Update("Ready for clap");
                }else{
                    int size=lowValues.size();
                    if(clipped||size>12&&peak>.06&&peak>Math.max(lastPeak*4,Math.sqrt(noiseFull)*10))overlap=true;
                    lastPeak=Math.max(peak,lastPeak*.90);lowValues.add(l);highValues.add(h);
                    quiet=p<Math.max(noiseFull*2.5,1e-10)?quiet+1:0;
                    if(size>=35&&quiet>=15||size>=450){
                        attempts++;
                        Decay lo=decay(toArray(lowValues),noiseLow),hi=decay(toArray(highValues),noiseHigh);
                        if(!overlap&&Double.isFinite(lo.seconds)&&Double.isFinite(hi.seconds)){lowEst.add(lo.seconds);highEst.add(hi.seconds);lastLow=lo.curve;lastHigh=hi.curve;}
                        if(lowEst.size()>=3||attempts>=9){out=finish();}
                        else{capturing=false;ambientBins=0;noiseLow=noiseHigh=noiseFull=0;out=new Update(overlap?"Clap rejected · repeat":Double.isFinite(lo.seconds)&&Double.isFinite(hi.seconds)?"Clap accepted":"Insufficient decay · repeat");}
                    }else out=new Update("Measuring decay");
                }
                binSamples=0;lowSum=highSum=power=peak=0;clipped=false;
                if(totalBins>=12000&&!ended)out=finish();
            }
            if(out!=null)out.accepted=lowEst.size();return out;
        }
        static double[] toArray(List<Double> list){double[] a=new double[list.size()];for(int i=0;i<a.length;i++)a[i]=list.get(i);return a;}
        @Override public Update finish(){
            ended=true;Update u=new Update("Insufficient accepted claps");u.done=true;u.accepted=lowEst.size();
            if(lowEst.size()<3)return u;
            u.state="Measurement complete";u.low=median(lowEst);u.high=median(highEst);u.duration=(u.low+u.high)/2;
            int n=Math.max(lastLow.length,lastHigh.length);u.times=new double[n];u.trace=new double[n];u.trace2=new double[n];
            for(int i=0;i<n;i++){u.times[i]=i*.01;u.trace[i]=i<lastLow.length?lastLow[i]:Double.NaN;u.trace2[i]=i<lastHigh.length?lastHigh[i]:Double.NaN;}
            return u;
        }
        @Override public void clear(){lowValues.clear();highValues.clear();lowEst.clear();highEst.clear();if(lastLow!=null)Arrays.fill(lastLow,0);if(lastHigh!=null)Arrays.fill(lastHigh,0);}
    }
}
