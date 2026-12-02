package local.pea.preview;

import android.app.KeyguardManager;
import android.nfc.cardemulation.HostApduService;
import android.os.Bundle;

/** Payload is ephemeral and armed only by a foreground activity. */
public final class NdefService extends HostApduService {
    private static Type4 session;
    static synchronized void arm(byte[] ndef) {arm(ndef,false);}
    static synchronized void arm(byte[] ndef,boolean mesh) {
        session=new Type4(ndef,mesh);
    }
    static synchronized void disarm() { session=null; }
    @Override public byte[] processCommandApdu(byte[] command, Bundle extras) {
        synchronized(NdefService.class) {
            KeyguardManager keyguard=getSystemService(KeyguardManager.class);
            if (session==null || keyguard==null || keyguard.isDeviceLocked()) {
                disarm(); return new byte[]{(byte)0x69,(byte)0x85};
            }
            return session.command(command);
        }
    }
    @Override public void onDeactivated(int reason) {
        synchronized(NdefService.class) { if(session!=null)session.reset(); }
    }
}
