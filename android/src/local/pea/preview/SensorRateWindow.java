package local.pea.preview;

import java.util.ArrayDeque;

/** Recent native event cadence, independent of display refresh. */
final class SensorRateWindow {
    private static final long WINDOW_NS=2_000_000_000L, STALE_NS=1_000_000_000L, MIN_SPAN_NS=250_000_000L;
    private static final int LIMIT=1024;
    private final ArrayDeque<Long> times=new ArrayDeque<>();
    void clear(){times.clear();}
    void add(long t){
        if(t<0||(!times.isEmpty()&&t<=times.peekLast()))return;
        times.addLast(t);
        while(!times.isEmpty()&&(t-times.peekFirst()>WINDOW_NS||times.size()>LIMIT))times.removeFirst();
    }
    Double hertz(long now){
        if(times.size()<2||now<times.peekLast()||now-times.peekLast()>STALE_NS)return null;
        long span=times.peekLast()-times.peekFirst();
        return span>=MIN_SPAN_NS?(times.size()-1)*1e9/span:null;
    }
}
