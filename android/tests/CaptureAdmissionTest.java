package local.pea.preview;
public final class CaptureAdmissionTest {
    private static void check(boolean ok,String message){if(!ok)throw new AssertionError(message);}
    public static void main(String[] args){
        CaptureAdmission a=new CaptureAdmission();
        check(a.offer("A"),"first capture");
        long old=a.ticket();
        check(!a.offer("B"),"second rejected");
        CaptureAdmission retained=a;
        check(retained.pending()&&retained.take().equals("A"),"recreation retains A");
        check(!a.pending()&&a.take().isEmpty(),"consumed once");
        check(a.offer("B"),"new capture");
        a.cancel(old);
        check(a.pending(),"stale cancellation rejected");
        a.cancel(a.ticket());
        check(!a.pending(),"current cancellation");
        check(a.offer("")&&!a.offer("C"),"quick capture owns slot");
        a.clear();
        check(!a.pending()&&!a.offer("x".repeat(512*1024+1)),"bounded and cleared");
        System.out.println("PASS: volatile capture admission, recreation, one-time consumption and stale cancellation");
    }
}
