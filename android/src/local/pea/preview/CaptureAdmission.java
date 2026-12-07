package local.pea.preview;

/** One volatile, unconsumed capture; retained only across Activity recreation. */
final class CaptureAdmission {
    private String pending;
    private long ticket;

    synchronized boolean offer(String text) {
        if(pending!=null||text==null||text.length()>512*1024)return false;
        pending=text;
        ticket++;
        return true;
    }
    synchronized boolean pending(){return pending!=null;}
    synchronized long ticket(){return ticket;}
    synchronized String take(){
        String value=pending;
        pending=null;
        return value==null?"":value;
    }
    synchronized void cancel(long expected){if(ticket==expected)pending=null;}
    synchronized void clear(){pending=null;}
}
