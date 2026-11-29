package local.pea.preview;
public final class CameraMeasurementsTest {
 static void check(boolean ok,String message){if(!ok)throw new AssertionError(message);}
 public static void main(String[] args){
  java.util.Random random=new java.util.Random(7);
  for(double rate:new double[]{48,72,110,156,14,24}){
   boolean pulse=rate>40;int n=pulse?480:1200;double[] t=new double[n],v=new double[n];
   for(int i=0;i<n;i++){t[i]=i*.05+random.nextDouble()*.005;v[i]=Math.sin(t[i]*rate*2*Math.PI/60)+.03*random.nextGaussian();}
   CameraMeasurements.Result r=CameraMeasurements.period(t,v,pulse);
   check(Math.abs(r.rate-rate)<rate*.05,"Rate "+rate+" "+r.rate);
  }
  double[] t=new double[400],v=new double[400];for(int i=0;i<t.length;i++){t[i]=i*.05;v[i]=random.nextGaussian();}
  check(!Double.isFinite(CameraMeasurements.period(t,v,true).rate),"Reject random noise");
  CameraMeasurements.Pulse p=new CameraMeasurements.Pulse();
  for(int i=0;i<400;i++){double[] g=new double[9];boolean[] valid=new boolean[9];for(int j=0;j<9;j++){g[j]=100+j+1.5*Math.sin(i*.05*72*2*Math.PI/60);valid[j]=true;}p.feed(i*.05,g,valid,false);}
  check(Math.abs(p.estimate().rate-72)<3,"Regional pulse agreement");
  p.feed(20,new double[9],new boolean[9],true);check(!Double.isFinite(p.estimate().rate),"Motion clears pulse");
  int w=96;byte[] a=new byte[w*w],b=new byte[w*w];random.nextBytes(a);for(int y=1;y<w;y++)for(int x=0;x<w;x++)b[y*w+x]=a[(y-1)*w+x];
  CameraMeasurements.Shift shift=CameraMeasurements.match(a,b,w,w,48,48);check(shift!=null&&shift.x==0&&shift.y==1,"Optical block shift");
  System.out.println("PASS: timestamped periodic signals, regional pulse agreement, noise/motion rejection, optical flow");
 }
}
