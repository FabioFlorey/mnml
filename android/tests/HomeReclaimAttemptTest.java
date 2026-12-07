package local.pea.preview;
public final class HomeReclaimAttemptTest {
    private static void check(boolean value){if(!value)throw new AssertionError();}
    public static void main(String[] args){
        HomeReclaimAttempt state=new HomeReclaimAttempt();
        long first=state.begin();check(first>0&&state.pending()&&state.begin()==0);
        check(state.finish(first)&&state.retry()); // timeout/invalid result
        long second=state.begin();check(second>first&&!state.finish(first));
        check(state.finish(second)&&state.retry()); // busy result
        long third=state.begin();check(third>second&&state.finish(third));
        check(!state.retry()&&state.begin()==0); // retain WebView, stop attempts
        state.reset();long next=state.begin();check(next>third);
        state.reset();check(!state.finish(next)); // navigation invalidates
        long current=state.begin();check(current>next&&!state.finish(next));
        check(state.finish(current)&&!state.pending()); // successful commit
        System.out.println("PASS: bounded snapshot retries, duplicate prevention, stale timeout/callback rejection and navigation reset");
    }
}
