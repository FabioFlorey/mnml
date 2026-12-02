package local.pea.preview;

public final class SensorRateWindowTest {
    private static void check(boolean value,String name){if(!value)throw new AssertionError(name);}
    public static void main(String[] args){
        SensorRateWindow w=new SensorRateWindow();
        check(w.hertz(0)==null,"no events");
        w.add(0);w.add(50_000_000L);
        check(w.hertz(50_000_000L)==null,"insufficient interval");
        for(int i=2;i<=60;i++)w.add(i*50_000_000L);
        check(Math.abs(w.hertz(3_000_000_000L)-20)<1e-8,"native 20 Hz rolling window");
        w.add(3_000_000_000L);w.add(2_900_000_000L);
        check(Math.abs(w.hertz(3_000_000_000L)-20)<1e-8,"duplicates and out-of-order events ignored");
        check(w.hertz(4_000_000_001L)==null,"stale rate");
        w.clear();check(w.hertz(4_000_000_001L)==null,"pause/reselection clears rate");
        for(int i=0;i<10000;i++)w.add(i*1_000_000L);
        check(Math.abs(w.hertz(9_999_000_000L)-1000)<1e-8,"bounded high-rate window");
        w.clear();w.add(10_000_000_000L);w.add(10_500_000_000L);w.add(11_000_000_000L);
        check(Math.abs(w.hertz(11_000_000_000L)-2)<1e-8,"low-rate sensor");
        System.out.println("PASS: native sensor event cadence, minimum observation span, duplicate rejection, staleness and bounded window");
    }
}
