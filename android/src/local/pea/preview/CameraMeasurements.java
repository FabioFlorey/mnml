package local.pea.preview;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

/** Pure analysis helpers for experimental optical measurements. No image storage. */
final class CameraMeasurements {
    static final class Result {
        double rate=Double.NaN,span,quality;
        int cycles;
        double[] times,trace,markers;
    }
    static double median(double[] a){if(a.length==0)return Double.NaN;double[] b=a.clone();Arrays.sort(b);return (b[(b.length-1)/2]+b[b.length/2])/2;}
    static double[] detrend(double[] a,int radius){
        double[] prefix=new double[a.length+1],out=new double[a.length];
        for(int i=0;i<a.length;i++)prefix[i+1]=prefix[i]+a[i];
        for(int i=0;i<a.length;i++){int lo=Math.max(0,i-radius),hi=Math.min(a.length,i+radius+1);out[i]=a[i]-(prefix[hi]-prefix[lo])/(hi-lo);}
        return out;
    }
    static double[] smooth(double[] a,int radius){
        double[] out=new double[a.length];for(int i=0;i<a.length;i++){int lo=Math.max(0,i-radius),hi=Math.min(a.length,i+radius+1);for(int j=lo;j<hi;j++)out[i]+=a[j]/(hi-lo);}return out;
    }
    /** Uniformly resample one uninterrupted segment, then compare normalized
     * autocorrelation and actual peak intervals. Reject inconsistent cycles. */
    static Result period(double[] time,double[] value,boolean pulse){
        Result r=new Result();if(time.length!=value.length||time.length<20)return r;
        double hz=pulse?20:10,span=time[time.length-1]-time[0];
        if(span<(pulse?9:15)||span>125)return r;
        int n=(int)Math.floor(span*hz)+1;double[] uniform=new double[n];
        int j=0;for(int i=0;i<n;i++){
            double t=time[0]+i/hz;while(j+1<time.length-1&&time[j+1]<t)j++;
            double dt=time[j+1]-time[j];if(dt<=0||dt>(pulse?.30:.6))return r;
            uniform[i]=value[j]+(value[j+1]-value[j])*Math.max(0,Math.min(1,(t-time[j])/dt));
        }
        double[] filtered=smooth(detrend(uniform,(int)(hz*(pulse?1.5:9))),pulse?1:3);
        double rms=Math.sqrt(Arrays.stream(filtered).map(v->v*v).average().orElse(0));
        if(!Double.isFinite(rms)||rms<(pulse?.0005:.035))return r;
        int min=(int)Math.ceil(hz*(pulse?.30:1.5)),max=Math.min(n/3,(int)Math.floor(hz*(pulse?1.5:10)));
        double[] corr=new double[max+1];int best=-1;
        for(int lag=min;lag<=max;lag++){double xy=0,xx=0,yy=0;for(int i=lag;i<n;i++){double a=filtered[i],b=filtered[i-lag];xy+=a*b;xx+=a*a;yy+=b*b;}corr[lag]=xx>0&&yy>0?xy/Math.sqrt(xx*yy):0;}
        double top=0;for(int i=min;i<=max;i++)top=Math.max(top,corr[i]);
        // The first strong local maximum avoids preferring two/three cycles.
        for(int i=min;i<=max;i++)if(corr[i]>=Math.max(.55,top*.88)&&(i==min||corr[i]>=corr[i-1])&&(i==max||corr[i]>=corr[i+1])){best=i;break;}
        if(best<0)return r;
        double expected=best/hz;ArrayList<Integer> peaks=new ArrayList<>();
        for(int i=1;i<n-1;i++){
            if(filtered[i]<rms*.30||filtered[i]<filtered[i-1]||filtered[i]<=filtered[i+1])continue;
            if(peaks.isEmpty()||i-peaks.get(peaks.size()-1)>=best*.55)peaks.add(i);
            else if(filtered[i]>filtered[peaks.get(peaks.size()-1)])peaks.set(peaks.size()-1,i);
        }
        if(peaks.size()<(pulse?7:4))return r;
        ArrayList<Double> intervals=new ArrayList<>();int consistent=0;double total=0;
        for(int i=1;i<peaks.size();i++){double dt=(peaks.get(i)-peaks.get(i-1))/hz;intervals.add(dt);if(Math.abs(dt/expected-1)<.25){consistent++;total+=dt;}}
        if(consistent<(pulse?6:3)||consistent<.85*intervals.size())return r;
        double rate=60*consistent/total;if(rate<(pulse?40:6)||rate>(pulse?200:40)||Math.abs(rate/(60/expected)-1)>.15)return r;
        r.rate=rate;r.cycles=consistent;r.span=total;r.quality=corr[best];r.times=new double[n];r.trace=filtered;r.markers=new double[peaks.size()];
        for(int i=0;i<n;i++)r.times[i]=time[0]+i/hz;
        for(int i=0;i<peaks.size();i++)r.markers[i]=time[0]+peaks.get(i)/hz;
        return r;
    }
    static double[] array(List<Double> list){double[] a=new double[list.size()];for(int i=0;i<a.length;i++)a[i]=list.get(i);return a;}
    static final class Pulse {
        final ArrayList<Double> time=new ArrayList<>();
        final ArrayList<double[]> signals=new ArrayList<>();
        double previousBrightness=Double.NaN;double[] previous;
        void clear(){time.clear();signals.clear();previousBrightness=Double.NaN;previous=null;}
        /** Regional green means and validity, with independent motion veto.
         * A frame is not accepted merely because its red mean is high. */
        boolean feed(double t,double[] green,boolean[] valid,boolean moving){
            double[] normalized=new double[green.length];int good=0;double mean=0;
            for(int i=0;i<green.length;i++)if(valid[i]&&green[i]>5&&green[i]<245){mean+=green[i];good++;}
            if(moving||good<4){clear();return false;}mean/=good;
            for(int i=0;i<green.length;i++)normalized[i]=valid[i]?green[i]/mean:Double.NaN;
            if(Double.isFinite(previousBrightness)&&Math.abs(mean/previousBrightness-1)>.12){clear();return false;}
            if(previous!=null){double diff=0;int n=0;for(int i=0;i<green.length;i++)if(Double.isFinite(normalized[i])&&Double.isFinite(previous[i])){diff+=Math.abs(normalized[i]-previous[i]);n++;}
                if(n<4||diff/n>.055){clear();return false;}}
            if(!time.isEmpty()&&(t<=time.get(time.size()-1)||t-time.get(time.size()-1)>.30)){clear();return false;}
            previousBrightness=mean;previous=normalized;double[] frame=new double[green.length];
            for(int i=0;i<green.length;i++)frame[i]=valid[i]?Math.log(green[i]):Double.NaN;
            time.add(t);signals.add(frame);
            while(time.size()>900||time.size()>1&&t-time.get(0)>30){time.remove(0);signals.remove(0);}
            return true;
        }
        double span(){return time.size()<2?0:time.get(time.size()-1)-time.get(0);}
        Result estimate(){
            Result empty=new Result();if(span()<9)return empty;
            double[] ts=array(time);ArrayList<Result> results=new ArrayList<>();
            for(int k=0;k<signals.get(0).length;k++){
                double[] v=new double[ts.length];boolean good=true;
                for(int i=0;i<v.length;i++){v[i]=signals.get(i)[k];if(!Double.isFinite(v[i])){good=false;break;}}
                if(!good)continue;Result r=period(ts,v,true);if(Double.isFinite(r.rate))results.add(r);
            }
            if(results.size()<4)return empty;
            double med=median(results.stream().mapToDouble(r->r.rate).toArray());ArrayList<Result> agrees=new ArrayList<>();
            for(Result r:results)if(Math.abs(r.rate-med)<Math.max(3,med*.04))agrees.add(r);
            if(agrees.size()<4)return empty;
            Result best=agrees.get(0);for(Result r:agrees)if(r.quality>best.quality)best=r;
            best.rate=median(agrees.stream().mapToDouble(r->r.rate).toArray());return best;
        }
    }
    static final class Shift {double x,y;Shift(double x,double y){this.x=x;this.y=y;}}
    /** Small normalized block matcher. The mean is removed before comparing
     * patches, so modest global exposure changes do not become motion. */
    static Shift match(byte[] old,byte[] now,int w,int h,int cx,int cy){
        int r=4,max=3;if(cx-r-max<0||cy-r-max<0||cx+r+max>=w||cy+r+max>=h)return null;
        double mean=0,var=0;int n=0;
        for(int y=-r;y<=r;y++)for(int x=-r;x<=r;x++){double v=old[(cy+y)*w+cx+x]&255;mean+=v;var+=v*v;n++;}
        mean/=n;var=var/n-mean*mean;if(var<25)return null;
        double best=Double.POSITIVE_INFINITY,second=Double.POSITIVE_INFINITY;int bx=0,by=0;
        for(int dy=-max;dy<=max;dy++)for(int dx=-max;dx<=max;dx++){
            double m=0;for(int y=-r;y<=r;y++)for(int x=-r;x<=r;x++)m+=now[(cy+y+dy)*w+cx+x+dx]&255;m/=n;
            double err=0;for(int y=-r;y<=r;y++)for(int x=-r;x<=r;x++){double d=(old[(cy+y)*w+cx+x]&255)-mean-(now[(cy+y+dy)*w+cx+x+dx]&255)+m;err+=d*d;}
            err/=n;if(err<best){second=best;best=err;bx=dx;by=dy;}else if(err<second)second=err;
        }
        if(best>var*.6||second-best<Math.max(.5,best*.03)||Math.abs(bx)==max||Math.abs(by)==max)return null;
        return new Shift(bx,by);
    }
    static final class Breath {
        final int size=96;byte[] previous;
        final ArrayList<Double> time=new ArrayList<>(),value=new ArrayList<>();
        final ArrayList<Result> segments=new ArrayList<>();
        double displacement,previousTime=Double.NaN;
        void gap(){if(time.size()>20){Result r=period(array(time),array(value),false);if(Double.isFinite(r.rate))segments.add(r);}time.clear();value.clear();previous=null;displacement=0;previousTime=Double.NaN;}
        boolean feed(double t,byte[] image,boolean moving){
            if(image.length!=size*size||moving){gap();return false;}
            if(previous==null){previous=image.clone();previousTime=t;return true;}
            if(t<=previousTime||t-previousTime>.6){gap();previous=image.clone();previousTime=t;return false;}
            ArrayList<Shift> bg=new ArrayList<>(),torso=new ArrayList<>();
            for(int x:new int[]{12,84})for(int y:new int[]{14,32,55}){Shift s=match(previous,image,size,size,x,y);if(s!=null)bg.add(s);}
            for(int x:new int[]{28,48,68})for(int y:new int[]{38,55,72}){Shift s=match(previous,image,size,size,x,y);if(s!=null)torso.add(s);}
            previous=image.clone();previousTime=t;
            if(bg.size()<3||torso.size()<4){gap();return false;}
            double dx=median(bg.stream().mapToDouble(s->s.x).toArray()),dy=median(bg.stream().mapToDouble(s->s.y).toArray());
            if(Math.hypot(dx,dy)>1.2){gap();return false;}
            double shift=median(torso.stream().mapToDouble(s->s.y-dy).toArray());
            int agrees=0;for(Shift s:torso)if(Math.abs(s.y-dy-shift)<=1&&Math.abs(s.x-dx)<=2)agrees++;
            if(agrees<4||agrees<torso.size()*.6){gap();return false;}
            displacement+=shift;time.add(t);value.add(displacement);return true;
        }
        Result finish(){
            gap();Result result=new Result();int cycles=0;double span=0;
            for(Result r:segments){cycles+=r.cycles;span+=r.span;}
            if(cycles<4||span<12)return result;
            result.rate=60*cycles/span;result.cycles=cycles;result.span=span;
            ArrayList<Double> ts=new ArrayList<>(),values=new ArrayList<>(),marks=new ArrayList<>();
            for(Result r:segments){if(!ts.isEmpty()){ts.add(ts.get(ts.size()-1)+.001);values.add(Double.NaN);}
                for(int i=0;i<r.times.length;i++){ts.add(r.times[i]);values.add(r.trace[i]);}
                for(double m:r.markers)marks.add(m);
            }
            result.times=array(ts);result.trace=array(values);result.markers=array(marks);return result;
        }
        void clear(){if(previous!=null)Arrays.fill(previous,(byte)0);previous=null;time.clear();value.clear();segments.clear();}
    }
}
