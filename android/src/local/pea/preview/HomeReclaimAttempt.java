package local.pea.preview;

/** UI-thread-only ownership of a bounded asynchronous navigation snapshot.
 * A timeout, route change or superseding request invalidates late callbacks. */
final class HomeReclaimAttempt {
    static final int MAX_ATTEMPTS=3;
    private long sequence, pending;
    private int attempts;

    long begin(){
        if(pending!=0||attempts>=MAX_ATTEMPTS)return 0;
        attempts++;
        return pending=++sequence;
    }
    boolean finish(long ticket){
        if(ticket==0||ticket!=pending)return false;
        pending=0;return true;
    }
    boolean retry(){return pending==0&&attempts<MAX_ATTEMPTS;}
    boolean pending(){return pending!=0;}
    void reset(){pending=0;attempts=0;}
}
