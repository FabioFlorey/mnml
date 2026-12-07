package local.pea.preview;

import java.util.ArrayList;

/** Offline position estimation. Reported accuracy remains an estimate, never a guaranteed bound. */
final class PositionEstimator {
    static final double R=6371008.8;
    static final class Sample {
        final double lat,lon,accuracy,speed;
        final long time;
        Sample(double lat,double lon,double accuracy,double speed,long time){
            this.lat=lat;this.lon=lon;this.accuracy=accuracy;this.speed=speed;this.time=time;
        }
    }
    static final class Estimate {
        final double lat,lon,accuracy; final int count; final long span;
        Estimate(double lat,double lon,double accuracy,int count,long span){
            this.lat=lat;this.lon=lon;this.accuracy=accuracy;this.count=count;this.span=span;
        }
    }
    private final ArrayList<Sample> window=new ArrayList<>();
    private Sample previous;
    private double[] state;
    private double variance;
    private Estimate live,precision;
    private int jumps,epoch;
    int epoch(){return epoch;}
    static boolean valid(Sample p){return p!=null&&Double.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Double.isFinite(p.lon)&&Math.abs(p.lon)<=180&&Double.isFinite(p.accuracy)&&p.accuracy>0&&p.accuracy<=1000&&p.time>=0;}
    static double[] unit(Sample p){double a=Math.toRadians(p.lat),b=Math.toRadians(p.lon);return new double[]{Math.cos(a)*Math.cos(b),Math.cos(a)*Math.sin(b),Math.sin(a)};}
    static double distance(double[] a,double[] b){return 2*R*Math.asin(Math.min(1,Math.hypot(Math.hypot(a[0]-b[0],a[1]-b[1]),a[2]-b[2])/2));}
    static double[] normalized(double[] p){double n=Math.hypot(Math.hypot(p[0],p[1]),p[2]);return new double[]{p[0]/n,p[1]/n,p[2]/n};}
    static Estimate result(double[] v,double accuracy,int count,long span){return new Estimate(Math.toDegrees(Math.atan2(v[2],Math.hypot(v[0],v[1]))),Math.toDegrees(Math.atan2(v[1],v[0])),accuracy,count,span);}
    void clear(){epoch++;window.clear();previous=null;state=null;live=precision=null;jumps=0;variance=0;}
    Estimate live(){return live;}
    Estimate precision(){return precision;}
    int samples(){return window.size();}
    long span(){return window.size()<2?0:window.get(window.size()-1).time-window.get(0).time;}
    boolean add(Sample p){
        if(!valid(p)||previous!=null&&p.time<=previous.time)return false;
        if(previous!=null&&p.time-previous.time>5000)clear();
        double[] obs=unit(p);
        double dt=previous==null?1:Math.max(.05,(p.time-previous.time)/1000.0);
        double rawStep=previous==null?0:distance(unit(previous),obs);
        boolean moving=Double.isFinite(p.speed)&&p.speed>.65;
        if(previous!=null&&rawStep>Math.max(30,4*Math.hypot(p.accuracy,previous.accuracy)+Math.max(4,Double.isFinite(p.speed)?p.speed:0)*dt)){
            window.clear();precision=null;
            // Do not jump on one anomalous fix. A repeated displacement
            // reinitializes promptly instead of pinning the user forever.
            if(++jumps<2)return false;
            clear();dt=1;
        }
        jumps=0;
        if(state==null){state=obs;variance=p.accuracy*p.accuracy;}
        else {
            // Adaptive position-only Kalman update on the unit sphere.
            // Increase process noise for motion, preserving responsiveness.
            double displacement=distance(state,obs);
            double process=moving?Math.max(8,3*p.speed):Math.max(1.2,displacement>2*p.accuracy?displacement/dt:1.2);
            variance+=process*process*dt*dt;
            double k=variance/(variance+p.accuracy*p.accuracy);
            if(moving)k=Math.max(.82,k);
            state=normalized(new double[]{state[0]+k*(obs[0]-state[0]),state[1]+k*(obs[1]-state[1]),state[2]+k*(obs[2]-state[2])});
            variance=Math.max(1,(1-k)*variance);
        }
        // Never imply that the filtered covariance is calibrated GNSS accuracy.
        live=result(state,Math.hypot(p.accuracy,distance(state,obs)),1,0);
        if(moving||p.accuracy>25||previous!=null&&rawStep>Math.max(5,Math.hypot(p.accuracy,previous.accuracy)*1.5)){
            window.clear();precision=null;
        }else{
            window.add(p);
            while(window.size()>120||p.time-window.get(0).time>60000)window.remove(0);
            precision=stationary();
        }
        previous=p;return true;
    }
    private Estimate stationary(){
        if(window.size()<12||span()<15000)return null;
        // A weighted medoid seed rejects isolated inconsistent observations.
        final int count=window.size();
        double[][] vectors=new double[count][];
        for(int i=0;i<count;i++)vectors[i]=unit(window.get(i));
        int index=0;double best=Double.POSITIVE_INFINITY;
        for(int i=0;i<count;i++){
            double score=0;
            for(int j=0;j<count;j++)score+=Math.min(50,distance(vectors[i],vectors[j]))/Math.max(2,window.get(j).accuracy);
            if(score<best){best=score;index=i;}
        }
        Sample seed=window.get(index);
        double[] center=unit(seed),sum={0,0,0};double w=0,reported=0;int n=0;long first=Long.MAX_VALUE,last=0;
        ArrayList<Sample> retained=new ArrayList<>();
        for(Sample p:window){
            double[] v=unit(p);
            if(distance(center,v)>Math.max(4,2*Math.hypot(seed.accuracy,p.accuracy)))continue;
            double q=1/Math.pow(Math.max(2,p.accuracy),2);
            for(int j=0;j<3;j++)sum[j]+=q*v[j];
            w+=q;reported+=q*p.accuracy;n++;first=Math.min(first,p.time);last=Math.max(last,p.time);retained.add(p);
        }
        if(n<12||n<window.size()*.8||last-first<15000||w<=0)return null;
        center=normalized(sum);
        double scatter=0;
        for(Sample p:retained){double q=1/Math.pow(Math.max(2,p.accuracy),2);scatter+=q*Math.pow(distance(center,unit(p)),2);}
        scatter=Math.sqrt(scatter/w);
        // Reject coherent drift across the window, not just individual jumps.
        if(distance(unit(retained.get(0)),unit(retained.get(n-1)))>Math.max(5,reported/w*1.5))return null;
        // Do not divide receiver accuracy by sqrt(N): satellite errors are correlated.
        return result(center,Math.max(2,Math.max(reported/w,scatter*2)),n,last-first);
    }
}
