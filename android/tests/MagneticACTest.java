package local.pea.preview;
public final class MagneticACTest {
    static void check(boolean ok,String msg){if(!ok)throw new AssertionError(msg);}
    static MagneticAC.Result run(double rate,boolean gap,double a,double b){
        MagneticAC ac=new MagneticAC();long now=0;
        for(int i=0;i<rate*3;i++){
            double t=i/rate+.00015*Math.sin(i*1.17);
            if(gap&&i%20==0)continue;
            now=1000000000L+(long)(t*1e9);
            ac.add(now,new float[]{(float)(40+.5*t+a*Math.sin(2*Math.PI*50*t)),(float)(-20+b*Math.cos(2*Math.PI*60*t)),35},2000);
        }
        return ac.read(now);
    }
    public static void main(String[] args){
        MagneticAC.Result r=run(200,false,4,6);
        check(Math.abs(r.at50-4/Math.sqrt(2))<.08,"50 Hz "+r.at50);
        check(Math.abs(r.at60-6/Math.sqrt(2))<.08,"60 Hz "+r.at60);
        r=run(200,false,0,0);check(r.at50<.0001&&r.at60<.0001,"DC rejected");
        r=run(100,false,4,6);check(!Double.isFinite(r.at50)&&!Double.isFinite(r.at60),"Reject low rate");
        r=run(140,false,4,0);check(Double.isFinite(r.at50)&&!Double.isFinite(r.at60),"Separate bandwidth");
        r=run(180,true,4,6);check(!Double.isFinite(r.at50)&&!Double.isFinite(r.at60),"Reject gaps");
        MagneticAC ac=new MagneticAC();ac.add(1000000000L,new float[]{10,20,30},100);
        check(!Double.isFinite(ac.read(2000000000L).at50),"No stale samples");
        ac.clear();check(!Double.isFinite(ac.read(2000000000L).rate),"Clear session");
        System.out.println("PASS: timestamped 50/60 Hz vector RMS, DC/drift rejection, rate/gap gates and reset");
    }
}
