package local.pea.preview;

import android.content.Context;
import java.io.File;
import java.security.KeyStore;

/** Upgrade cleanup only. Never creates, loads or saves any Communicator data. */
final class MeshIdentityStore {
    private static final String ALIAS="mnml.communicator.identity.v1";
    static boolean purgeLegacy(Context context){
        boolean ok=true;
        // Crypto-erase the legacy wrapping key before deleting its encrypted files.
        try{
            KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
            if(store.containsAlias(ALIAS))store.deleteEntry(ALIAS);
            if(store.containsAlias(ALIAS))ok=false;
        }catch(Exception e){ok=false;}
        File dir=context.getNoBackupFilesDir();
        for(String base:new String[]{"communicator-identity-v1","communicator-contacts-v1","communicator-touched-contacts-v2"}){
            for(String suffix:new String[]{"",".bak",".new"}){
                File file=new File(dir,base+suffix);
                if(file.exists()&&!file.delete())ok=false;
            }
        }
        return ok;
    }
}
