package local.pea.preview;
public final class PositionEstimatorTest {
    static final double DEG=180/Math.PI/PositionEstimator.R;
    static PositionEstimator.Sample p(double x,double y,double a,double v,long t){return new PositionEstimator.Sample(y*DEG,x*DEG,a,v,t);}
    static double x(PositionEstimator.Estimate e){return e.lon/DEG;}
    static double y(PositionEstimator.Estimate e){return e.lat/DEG;}
    static void check(boolean b,String m){if(!b)throw new AssertionError(m);}
    public static void main(String[] args){
        PositionEstimator s=new PositionEstimator();
        check(!s.add(p(0,0,-1,0,0)),"invalid accuracy");
        java.util.Random random=new java.util.Random(802);
        double raw=0,filtered=0;
        for(int i=0;i<60;i++){
            double x=random.nextGaussian()*1.8,y=random.nextGaussian()*1.8;
            check(s.add(p(x,y,5,0,i*1000L)),"fresh sample");
            raw+=x*x+y*y;filtered+=Math.pow(x(s.live()),2)+Math.pow(y(s.live()),2);
            if(i<15)check(s.precision()==null,"minimum 15 seconds");
        }
        check(filtered<raw*.6,"stationary noise reduction "+filtered+"/"+raw);
        check(s.precision()!=null,"stationary estimate");
        check(Math.hypot(x(s.precision()),y(s.precision()))<1,"weighted estimate");
        check(s.precision().accuracy>=4.999,"no fictitious confidence gain");
        check(!s.add(p(0,0,5,0,59000)),"duplicate timestamp");
        check(!s.add(p(200,0,5,0,60000)),"reject isolated jump");
        check(s.precision()==null,"outlier clears stationary capture");
        check(s.add(p(0,0,5,0,61000)),"recover after jump");
        check(Math.abs(x(s.live()))<3,"no outlier contamination");
        for(int i=1;i<=30;i++){
            check(s.add(p(i*1.6,0,4,1.6,61000+i*1000L)),"walking");
            check(Math.abs(x(s.live())-i*1.6)<2,"walking responsiveness");
            check(s.precision()==null,"motion clears precision");
        }
        check(s.add(p(250,0,4,0,99000)),"gap resets filter");
        check(Math.abs(x(s.live())-250)<.001,"no bridging missing interval");
        check(s.samples()==1&&s.precision()==null,"fresh window");
        check(!s.add(p(450,0,4,0,100000)),"first relocation rejected");
        check(s.add(p(450,0,4,0,101000)),"repeated relocation accepted");
        check(Math.abs(x(s.live())-450)<.001,"relocation reinitializes");
        s.clear();
        for(int i=0;i<20;i++)s.add(new PositionEstimator.Sample(10,i%2==0?179.99999:-179.99999,4,0,i*1000L));
        check(s.precision()!=null&&Math.abs(s.precision().lon)>179.99,"antimeridian mean");
        s.clear();check(s.live()==null&&s.precision()==null&&s.samples()==0,"lifecycle reset");
        System.out.printf("PASS: stationary RMS %.2f -> %.2f m; outlier, walking, duplicate, gap, relocation, antimeridian and conservative uncertainty%n",Math.sqrt(raw/60),Math.sqrt(filtered/60));
    }
}
