package local.pea.preview;

import android.content.Context;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.AtomicFile;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.KeyStore;
import java.util.*;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Persistent contact identity and trust list, encrypted with an Android Keystore AES key.
 *  Group state is deliberately never written here. */
final class MeshIdentityStore {
    private static final String ALIAS="mnml.communicator.identity.v1";
    private final AtomicFile identity,contacts;
    MeshIdentityStore(Context context){
        File dir=context.getNoBackupFilesDir();
        identity=new AtomicFile(new File(dir,"communicator-identity-v1"));
        contacts=new AtomicFile(new File(dir,"communicator-contacts-v1"));
    }
    private static boolean exists(AtomicFile file){
        File base=file.getBaseFile();
        return base.exists()||new File(base.getPath()+".bak").exists()||new File(base.getPath()+".new").exists();
    }
    private SecretKey key(boolean create)throws Exception{
        KeyStore store=KeyStore.getInstance("AndroidKeyStore");store.load(null);
        if(store.containsAlias(ALIAS)){
            java.security.Key key=store.getKey(ALIAS,null);
            if(!(key instanceof SecretKey))throw new IOException("Identity storage unavailable");
            return (SecretKey)key;
        }
        if(!create||exists(identity)||exists(contacts))throw new IOException("Identity storage unavailable");
        KeyGenerator generator=KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES,"AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS,KeyProperties.PURPOSE_ENCRYPT|KeyProperties.PURPOSE_DECRYPT)
            .setKeySize(256).setBlockModes(KeyProperties.BLOCK_MODE_GCM).setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setRandomizedEncryptionRequired(true).build());
        return generator.generateKey();
    }
    private byte[] read(AtomicFile file,String domain,int limit)throws Exception{
        byte[] raw;
        try(InputStream in=file.openRead()){
            ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buffer=new byte[1024];int n;
            while((n=in.read(buffer))!=-1){if(out.size()+n>limit+29)throw new IOException("Identity storage size");out.write(buffer,0,n);}
            raw=out.toByteArray();
        }
        if(raw.length<29||raw[0]!=1)throw new IOException("Identity storage format");
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(Cipher.DECRYPT_MODE,key(false),new GCMParameterSpec(128,raw,1,12));
        cipher.updateAAD(domain.getBytes(StandardCharsets.US_ASCII));
        return cipher.doFinal(raw,13,raw.length-13);
    }
    private void write(AtomicFile file,String domain,byte[] clear)throws Exception{
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");cipher.init(Cipher.ENCRYPT_MODE,key(true));
        cipher.updateAAD(domain.getBytes(StandardCharsets.US_ASCII));byte[] nonce=cipher.getIV();
        if(nonce.length!=12)throw new IOException("Identity storage nonce");
        byte[] ciphertext=cipher.doFinal(clear);
        FileOutputStream out=file.startWrite();
        try{out.write(1);out.write(nonce);out.write(ciphertext);file.finishWrite(out);}
        catch(Exception e){file.failWrite(out);throw e;}
    }
    synchronized MeshProtocol.Identity loadIdentity()throws Exception{
        if(exists(identity)){
            byte[] clear=read(identity,"mnml-identity-v1",8192);
            try{return MeshProtocol.Identity.decode(clear);}finally{Arrays.fill(clear,(byte)0);}
        }
        if(exists(contacts))throw new IOException("Missing persistent identity");
        MeshProtocol.Identity result=MeshProtocol.generateIdentity(MeshProtocol.CONTACT_ID);
        byte[] raw=result.encode();
        try{write(identity,"mnml-identity-v1",raw);}finally{Arrays.fill(raw,(byte)0);}
        return result;
    }
    synchronized List<String> loadContacts()throws Exception{
        if(!exists(contacts))return Collections.emptyList();
        byte[] clear=read(contacts,"mnml-contacts-v1",16384);
        try(DataInputStream data=new DataInputStream(new ByteArrayInputStream(clear))){
            int n=data.readUnsignedByte();if(n>MeshProtocol.MAX_MEMBERS-1)throw new IOException("Contact count");
            ArrayList<String> result=new ArrayList<>();
            for(int i=0;i<n;i++){int length=data.readUnsignedShort();if(length<1||length>MeshProtocol.MAX_KEY_TEXT)throw new IOException("Contact size");byte[] raw=new byte[length];data.readFully(raw);result.add(new String(raw,StandardCharsets.US_ASCII));}
            if(data.read()!=-1)throw new IOException("Contact format");
            return result;
        }finally{Arrays.fill(clear,(byte)0);}
    }
    synchronized void saveContacts(List<String> keys)throws Exception{
        if(keys.size()>MeshProtocol.MAX_MEMBERS-1)throw new IOException("Contact count");
        ByteArrayOutputStream bytes=new ByteArrayOutputStream();
        try(DataOutputStream data=new DataOutputStream(bytes)){
            data.writeByte(keys.size());
            for(String key:keys){byte[] raw=key.getBytes(StandardCharsets.US_ASCII);if(raw.length>MeshProtocol.MAX_KEY_TEXT)throw new IOException("Contact size");data.writeShort(raw.length);data.write(raw);}
        }
        byte[] clear=bytes.toByteArray();try{write(contacts,"mnml-contacts-v1",clear);}finally{Arrays.fill(clear,(byte)0);}
    }
}
