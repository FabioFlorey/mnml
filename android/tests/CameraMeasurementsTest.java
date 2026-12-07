package local.pea.preview;
public final class CameraMeasurementsTest {
 static void check(boolean ok,String message){if(!ok)throw new AssertionError(message);}
 public static void main(String[] args){
  java.util.Random random=new java.util.Random(7);
  for(double rate:new double[]{48,72,110,156}){
   boolean pulse=true;int n=480;double[] t=new double[n],v=new double[n];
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
  System.out.println("PASS: timestamped periodic signals, regional pulse agreement, noise/motion rejection");
 }
}
