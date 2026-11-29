package local.pea.preview;

import java.io.*;
import java.math.BigInteger;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import org.bouncycastle.bcpg.*;
import org.bouncycastle.bcpg.sig.KeyFlags;
import org.bouncycastle.crypto.AsymmetricCipherKeyPair;
import org.bouncycastle.crypto.digests.SHA256Digest;
import org.bouncycastle.crypto.generators.RSAKeyPairGenerator;
import org.bouncycastle.crypto.params.RSAKeyGenerationParameters;
import org.bouncycastle.crypto.params.X25519PrivateKeyParameters;
import org.bouncycastle.crypto.params.X25519PublicKeyParameters;
import org.bouncycastle.crypto.params.HKDFParameters;
import org.bouncycastle.crypto.generators.HKDFBytesGenerator;
import javax.crypto.Mac;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.bouncycastle.crypto.signers.RSADigestSigner;
import org.bouncycastle.openpgp.*;
import org.bouncycastle.openpgp.operator.bc.*;

/** One volatile, anonymous OpenPGP session. Relays need not be recipients. */
final class MeshProtocol {
    static final int MAX_PACKET=6144, MAX_MESSAGES=48, MAX_SEEN=2048, MAX_MEMBERS=8, MAX_KEY_TEXT=2048;
    static final int NONCE=32, PROOF=384, LINK_TAG=32, MAX_WIRE=MAX_PACKET+LINK_TAG;
    static final long TTL=900000L, SESSION_TTL=3600000L;
    static final SecureRandom RANDOM=new SecureRandom();
    // Common to all installations, never derived from a room or participant key.
    static final UUID SERVICE=UUID.fromString("6d6e6d6c-0003-4d45-5348-000000000002");
    static final String USER_ID="mnml ephemeral room key";
    static final String CONTACT_ID="mnml private contact key";
    private static final byte[] DOMAIN="mnml-communicator-message-v3\0".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] INVITE="mnml-communicator-invite-v3\0".getBytes(StandardCharsets.US_ASCII);
    private static final byte[] GROUP_AAD="mnml-communicator-group-v3\0".getBytes(StandardCharsets.US_ASCII);
    private final String username;
    private Identity direct;
    private byte[] groupKey,groupContext;
    private boolean host;
    private final LinkedHashMap<String,PGPPublicKey> contacts=new LinkedHashMap<>();
    private final LinkedHashMap<String,String> contactArmor=new LinkedHashMap<>();
    private final HashSet<String> messageIds=new HashSet<>(),opaqueIds=new HashSet<>();
    private PGPKeyPair own;
    private PGPPublicKeyRing publicRing;
    private final LinkedHashMap<String,PGPPublicKey> trusted=new LinkedHashMap<>();
    private final LinkedHashMap<String,Packet> packets=new LinkedHashMap<>();
    private final HashSet<String> seen=new HashSet<>();
    final LinkedHashMap<String,Message> messages=new LinkedHashMap<>();

    static final class Packet {
        final byte[] bytes;final long received;
        Packet(byte[] b,long t){bytes=b.clone();received=t;}
    }
    static final class Message {
        final String id,text,author,contact;final boolean privateMessage;final long received;
        Message(String i,String t,String a,String c,boolean dm,long stamp){id=i;text=t;author=a;contact=c;privateMessage=dm;received=stamp;}
    }
    static final class Identity {
        final PGPKeyPair pair;
        final PGPPublicKeyRing publicRing;
        final PGPSecretKeyRing secretRing;
        private Identity(PGPSecretKeyRing ring)throws Exception{
            secretRing=ring;publicRing=ring.toCertificate();pair=ring.getSecretKey().extractKeyPair(null);
        }
        static Identity decode(byte[] raw)throws Exception{
            if(raw==null||raw.length>8192)throw new IOException("Identity size");
            Identity identity=new Identity(new PGPSecretKeyRing(raw,new BcKeyFingerprintCalculator()));
            parseKey(armor(identity.publicRing),CONTACT_ID,null);
            return identity;
        }
        byte[] encode()throws IOException{return secretRing.getEncoded();}
        String fingerprint(){return hex(pair.getPublicKey().getFingerprint());}
        String publicKey()throws IOException{return armor(publicRing);}
    }
    static Identity generateIdentity(String userId)throws Exception{
        RSAKeyPairGenerator generator=new RSAKeyPairGenerator();
        generator.init(new RSAKeyGenerationParameters(BigInteger.valueOf(65537),RANDOM,3072,100));
        AsymmetricCipherKeyPair pair=generator.generateKeyPair();
        PGPKeyPair key=new BcPGPKeyPair(PGPPublicKey.RSA_GENERAL,pair,new Date());
        PGPSignatureSubpacketGenerator flags=new PGPSignatureSubpacketGenerator();
        flags.setKeyFlags(false,KeyFlags.SIGN_DATA|KeyFlags.ENCRYPT_COMMS|KeyFlags.ENCRYPT_STORAGE|KeyFlags.CERTIFY_OTHER);
        flags.setPreferredSymmetricAlgorithms(false,new int[]{SymmetricKeyAlgorithmTags.AES_256});
        flags.setPreferredHashAlgorithms(false,new int[]{HashAlgorithmTags.SHA256});
        PGPKeyRingGenerator ring=new PGPKeyRingGenerator(PGPSignature.POSITIVE_CERTIFICATION,key,userId,
            new BcPGPDigestCalculatorProvider().get(HashAlgorithmTags.SHA1),flags.generate(),null,
            new BcPGPContentSignerBuilder(key.getPublicKey().getAlgorithm(),HashAlgorithmTags.SHA256),null);
        return new Identity(ring.generateSecretKeyRing());
    }
    MeshProtocol()throws Exception{this(generateIdentity(CONTACT_ID));}
    MeshProtocol(Identity persistent)throws Exception{
        direct=persistent;Identity ephemeral=generateIdentity(USER_ID);
        own=ephemeral.pair;publicRing=ephemeral.publicRing;
        username=alias(own.getPublicKey());
    }
    String username(){return username;}
    private static String alias(PGPPublicKey key){return "mnml-"+hex(key.getFingerprint()).substring(0,12);}
    String contactFingerprint(){return direct.fingerprint();}
    String contactPublicKey()throws IOException{return direct.publicKey();}
    static String armor(PGPPublicKeyRing ring)throws IOException{
        ByteArrayOutputStream out=new ByteArrayOutputStream();
        try(ArmoredOutputStream armor=new ArmoredOutputStream(out)){armor.clearHeaders();ring.encode(armor);}
        return out.toString("US-ASCII");
    }
    static byte[] random(int n){byte[] b=new byte[n];RANDOM.nextBytes(b);return b;}
    static String hex(byte[] b){StringBuilder s=new StringBuilder();for(byte v:b){s.append(Character.forDigit((v&255)>>>4,16));s.append(Character.forDigit(v&15,16));}return s.toString();}
    static String id(byte[] packet){try{return hex(MessageDigest.getInstance("SHA-256").digest(packet));}catch(GeneralSecurityException e){throw new IllegalStateException(e);}}
    String fingerprint(){return hex(own.getPublicKey().getFingerprint());}
    String publicKey()throws IOException{return armor(publicRing);}
    int members(){return trusted.size();}
    List<String> memberFingerprints(){return new ArrayList<>(trusted.keySet());}
    List<String> contactFingerprints(){return new ArrayList<>(contacts.keySet());}
    boolean groupReady(){return groupKey!=null;}
    boolean isHost(){return host;}
    /** Only explicitly imported, self-certified, compatible ephemeral public keys are trusted. */
    private static PGPPublicKey parseKey(String armor,String userId,String self) throws Exception {
        if(armor==null||armor.length()>MAX_KEY_TEXT||!armor.trim().startsWith("-----BEGIN PGP PUBLIC KEY BLOCK-----")||!armor.trim().endsWith("-----END PGP PUBLIC KEY BLOCK-----"))throw new IllegalArgumentException("Invalid public key");
        PGPObjectFactory f=new PGPObjectFactory(PGPUtil.getDecoderStream(new ByteArrayInputStream(armor.trim().getBytes(StandardCharsets.US_ASCII))),new BcKeyFingerprintCalculator());
        Object o=f.nextObject();
        if(!(o instanceof PGPPublicKeyRing)||f.nextObject()!=null)throw new IllegalArgumentException("Invalid public key");
        PGPPublicKeyRing ring=(PGPPublicKeyRing)o;Iterator<PGPPublicKey> keys=ring.getPublicKeys();
        PGPPublicKey key=keys.next();
        if(keys.hasNext()||key.getVersion()!=4||key.getFingerprint().length!=20||key.getAlgorithm()!=PGPPublicKey.RSA_GENERAL||key.getBitStrength()!=3072||!key.isMasterKey()||key.hasRevocation())throw new IllegalArgumentException("Unsupported public key");
        Iterator<String> users=key.getUserIDs();
        if(!users.hasNext()||!userId.equals(users.next())||users.hasNext())throw new IllegalArgumentException("Unsupported public key");
        org.bouncycastle.crypto.params.RSAKeyParameters rsa=(org.bouncycastle.crypto.params.RSAKeyParameters)new BcPGPKeyConverter().getPublicKey(key);
        if(!rsa.getExponent().equals(BigInteger.valueOf(65537))||!rsa.getModulus().testBit(0))throw new IllegalArgumentException("Unsupported public key");
        boolean valid=false;Iterator<PGPSignature> sigs=key.getSignaturesForID(userId);
        while(sigs!=null&&sigs.hasNext()){
            PGPSignature sig=sigs.next();
            if(sig.getSignatureType()!=PGPSignature.POSITIVE_CERTIFICATION||sig.getHashAlgorithm()!=HashAlgorithmTags.SHA256)continue;
            sig.init(new BcPGPContentVerifierBuilderProvider(),key);
            if(sig.verifyCertification(userId,key)){valid=true;break;}
        }
        if(!valid)throw new IllegalArgumentException("Invalid public key certification");
        String fp=hex(key.getFingerprint());
        if(fp.equals(self))throw new IllegalArgumentException("This is your own public key");
        return key;
    }
    String previewKey(String armor)throws Exception{return hex(parseKey(armor,USER_ID,fingerprint()).getFingerprint());}
    String importKey(String armor)throws Exception{return importKey(armor,null);}
    String importKey(String armor,String expected)throws Exception {
        PGPPublicKey key=parseKey(armor,USER_ID,fingerprint());String fp=hex(key.getFingerprint());
        if(groupReady()&&!trusted.containsKey(fp))throw new IllegalArgumentException("Group membership locked");
        if(expected!=null&&!fp.equals(expected))throw new IllegalArgumentException("Public key changed");
        if(!trusted.containsKey(fp)&&trusted.size()>=MAX_MEMBERS-1)throw new IllegalArgumentException("Room member limit reached");
        trusted.put(fp,key);return fp;
    }
    String previewContact(String armor)throws Exception{return hex(parseKey(armor,CONTACT_ID,contactFingerprint()).getFingerprint());}
    String importContact(String armor,String expected)throws Exception{
        PGPPublicKey key=parseKey(armor,CONTACT_ID,contactFingerprint());String fp=hex(key.getFingerprint());
        if(!fp.equals(expected))throw new IllegalArgumentException("Public key changed");
        if(!contacts.containsKey(fp)&&contacts.size()>=MAX_MEMBERS-1)throw new IllegalArgumentException("Contact limit reached");
        contacts.put(fp,key);contactArmor.put(fp,armor.trim());return fp;
    }
    List<String> contactKeys(){return new ArrayList<>(contactArmor.values());}
    void removeContact(String fp){contacts.remove(fp);contactArmor.remove(fp);}
    void loadContact(String armor)throws Exception{importContact(armor,previewContact(armor));}
    private byte[] roster()throws Exception{
        ArrayList<String> fps=new ArrayList<>(trusted.keySet());fps.add(fingerprint());Collections.sort(fps);
        return MessageDigest.getInstance("SHA-256").digest(String.join("",fps).getBytes(StandardCharsets.US_ASCII));
    }
    private void setGroup(byte[] secret,boolean creator)throws Exception{
        if(groupReady()||secret.length!=32||trusted.isEmpty())throw new IllegalArgumentException("Group membership locked");
        byte[] context=MessageDigest.getInstance("SHA-256").digest(join(GROUP_AAD,roster(),secret));
        groupKey=secret.clone();groupContext=context;host=creator;
    }
    void createGroup()throws Exception{byte[] secret=random(32);try{setGroup(secret,true);}finally{Arrays.fill(secret,(byte)0);}}
    String invite(String fingerprint)throws Exception{
        if(!host||!groupReady()||!trusted.containsKey(fingerprint))throw new IllegalArgumentException("Invalid invitation recipient");
        byte[] payload=join(INVITE,roster(),groupKey);
        try{
            byte[] packet=encrypt(signed(payload,own),Collections.singletonList(trusted.get(fingerprint)));
            ByteArrayOutputStream out=new ByteArrayOutputStream();
            try(ArmoredOutputStream armor=new ArmoredOutputStream(out)){armor.clearHeaders();armor.write(packet);}
            String text=out.toString("US-ASCII");
            if(text.length()>MAX_KEY_TEXT)throw new IOException("Invitation too large");
            return text;
        }finally{Arrays.fill(payload,(byte)0);}
    }
    String acceptInvite(String armor)throws Exception{
        if(groupReady()||armor==null||armor.length()>MAX_KEY_TEXT||!armor.trim().startsWith("-----BEGIN PGP MESSAGE-----")||!armor.trim().endsWith("-----END PGP MESSAGE-----"))throw new IllegalArgumentException("Invalid group invitation");
        byte[] encrypted;
        try(InputStream in=PGPUtil.getDecoderStream(new ByteArrayInputStream(armor.trim().getBytes(StandardCharsets.US_ASCII)))){encrypted=bounded(in,MAX_PACKET);}
        byte[] clear=decrypt(encrypted,own,1);
        if(clear==null)throw new IllegalArgumentException("Invalid group invitation");
        Verified verified=verify(clear,trusted.values(),INVITE.length+64);
        try{
            if(verified==null||verified.payload.length!=INVITE.length+64||!prefix(verified.payload,INVITE)||
                !MessageDigest.isEqual(Arrays.copyOfRange(verified.payload,INVITE.length,INVITE.length+32),roster()))throw new IllegalArgumentException("Invitation or group roster mismatch");
            byte[] secret=Arrays.copyOfRange(verified.payload,INVITE.length+32,verified.payload.length);
            try{setGroup(secret,false);}finally{Arrays.fill(secret,(byte)0);}
            return hex(verified.key.getFingerprint());
        }finally{Arrays.fill(clear,(byte)0);if(verified!=null)Arrays.fill(verified.payload,(byte)0);}
    }
    /** Transport proofs contain no key IDs. Fresh nonces and role separation prevent replay/reflection. */
    byte[] prove(byte[] challenge,byte[] clientNonce,boolean server) throws Exception {
        RSADigestSigner signer=new RSADigestSigner(new SHA256Digest());
        signer.init(true,new BcPGPKeyConverter().getPrivateKey(own.getPrivateKey()));
        if(!groupReady())throw new IllegalStateException("Group key required");
        byte[] data=join(proofData(challenge,clientNonce,server),groupContext);signer.update(data,0,data.length);
        return signer.generateSignature();
    }
    boolean verifyProof(byte[] challenge,byte[] clientNonce,boolean server,byte[] proof){
        if(!groupReady()||proof==null||proof.length!=PROOF)return false;
        try{
            byte[] data=join(proofData(challenge,clientNonce,server),groupContext);
            for(PGPPublicKey key:trusted.values()){
                RSADigestSigner verifier=new RSADigestSigner(new SHA256Digest());
                verifier.init(false,new BcPGPKeyConverter().getPublicKey(key));verifier.update(data,0,data.length);
                if(verifier.verifySignature(proof))return true;
            }
        }catch(Exception ignored){}
        return false;
    }
    private static byte[] proofData(byte[] challenge,byte[] clientNonce,boolean server){
        if(challenge.length!=NONCE||clientNonce.length!=NONCE)throw new IllegalArgumentException("Challenge");
        byte[] prefix="mnml-communicator-transport-v3\0".getBytes(StandardCharsets.US_ASCII);
        byte[] out=new byte[prefix.length+1+2*NONCE];System.arraycopy(prefix,0,out,0,prefix.length);
        out[prefix.length]=(byte)(server?1:0);System.arraycopy(challenge,0,out,prefix.length+1,NONCE);System.arraycopy(clientNonce,0,out,prefix.length+1+NONCE,NONCE);return out;
    }
    /** Ephemeral X25519 authenticates each link's framed ciphertext after the signed handshake. */
    static final class Link {
        private final byte[] key=new byte[32];
        private final boolean server;
        private int sent,received;
        Link(X25519PrivateKeyParameters local,byte[] challenge,byte[] clientNonce,boolean server){
            this.server=server;byte[] shared=new byte[32];
            try{
                local.generateSecret(new X25519PublicKeyParameters(server?clientNonce:challenge,0),shared,0);
                HKDFBytesGenerator hkdf=new HKDFBytesGenerator(new SHA256Digest());
                hkdf.init(new HKDFParameters(shared,proofData(challenge,clientNonce,true),"mnml-link-v3".getBytes(StandardCharsets.US_ASCII)));
                hkdf.generateBytes(key,0,key.length);
            }finally{Arrays.fill(shared,(byte)0);}
        }
        private byte[] mac(byte[] p,int length,boolean fromServer,int sequence)throws GeneralSecurityException{
            Mac m=Mac.getInstance("HmacSHA256");m.init(new SecretKeySpec(key,"HmacSHA256"));
            m.update((byte)(fromServer?1:0));m.update(java.nio.ByteBuffer.allocate(4).putInt(sequence).array());m.update(p,0,length);
            return m.doFinal();
        }
        byte[] wrap(byte[] p)throws GeneralSecurityException{
            if(p.length<1||p.length>MAX_PACKET||sent>=MAX_MESSAGES)throw new GeneralSecurityException("Link packet");
            byte[] out=Arrays.copyOf(p,p.length+LINK_TAG);
            System.arraycopy(mac(p,p.length,server,sent++),0,out,p.length,LINK_TAG);return out;
        }
        byte[] unwrap(byte[] wire)throws GeneralSecurityException{
            int n=wire.length-LINK_TAG;
            if(n<1||n>MAX_PACKET||received>=MAX_MESSAGES||!MessageDigest.isEqual(mac(wire,n,!server,received),Arrays.copyOfRange(wire,n,wire.length)))throw new GeneralSecurityException("Link authentication");
            received++;return Arrays.copyOf(wire,n);
        }
        List<byte[]> wrap(List<byte[]> packets)throws GeneralSecurityException{
            List<byte[]> result=new ArrayList<>();for(byte[] p:packets)result.add(wrap(p));return result;
        }
        void clear(){Arrays.fill(key,(byte)0);}
    }
    void expire(long now){packets.values().removeIf(p->now-p.received>=TTL);messages.values().removeIf(m->now-m.received>=TTL);}
    static byte[] join(byte[]... parts){
        int n=0;for(byte[] p:parts)n+=p.length;byte[] out=new byte[n];int off=0;
        for(byte[] p:parts){System.arraycopy(p,0,out,off,p.length);off+=p.length;}return out;
    }
    private static boolean prefix(byte[] value,byte[] start){return value.length>=start.length&&Arrays.equals(Arrays.copyOf(value,start.length),start);}
    private static byte[] signed(byte[] payload,PGPKeyPair key)throws Exception{
        PGPSignatureGenerator signature=new PGPSignatureGenerator(new BcPGPContentSignerBuilder(PGPPublicKey.RSA_GENERAL,HashAlgorithmTags.SHA256),key.getPublicKey());
        signature.init(PGPSignature.BINARY_DOCUMENT,key.getPrivateKey());signature.update(payload);
        ByteArrayOutputStream inner=new ByteArrayOutputStream();
        signature.generateOnePassVersion(false).encode(inner);
        PGPLiteralDataGenerator literal=new PGPLiteralDataGenerator();
        try(OutputStream data=literal.open(inner,PGPLiteralData.BINARY,"",payload.length,new Date(0))){data.write(payload);}
        signature.generate().encode(inner);return inner.toByteArray();
    }
    private static byte[] encrypt(byte[] clear,List<PGPPublicKey> recipients)throws Exception{
        ByteArrayOutputStream outer=new ByteArrayOutputStream();
        PGPEncryptedDataGenerator enc=new PGPEncryptedDataGenerator(new BcPGPDataEncryptorBuilder(SymmetricKeyAlgorithmTags.AES_256)
            .setWithAEAD(AEADAlgorithmTags.GCM,6).setUseV6AEAD().setSecureRandom(RANDOM));
        List<PGPPublicKey> shuffled=new ArrayList<>(recipients);Collections.shuffle(shuffled,RANDOM);
        for(PGPPublicKey recipient:shuffled)enc.addMethod(new BcPublicKeyKeyEncryptionMethodGenerator(recipient).setSecureRandom(RANDOM).setUseWildcardRecipient(true));
        try(OutputStream encrypted=enc.open(outer,clear.length)){encrypted.write(clear);}
        return outer.toByteArray();
    }
    /** Returns null for a structurally valid but unreadable envelope; malformed packets throw. */
    private static byte[] decrypt(byte[] packet,PGPKeyPair own,int count)throws Exception{
        if(packet.length<100||packet.length>MAX_PACKET)throw new IOException("Envelope size");
        PGPObjectFactory f=new PGPObjectFactory(packet,new BcKeyFingerprintCalculator());Object o=f.nextObject();
        if(!(o instanceof PGPEncryptedDataList))throw new IOException("Envelope");
        PGPEncryptedDataList list=(PGPEncryptedDataList)o;
        if(list.size()!=count)throw new IOException("Recipients");
        for(PGPEncryptedData entry:list){
            if(!(entry instanceof PGPPublicKeyEncryptedData)||!entry.isAEAD())throw new IOException("Envelope");
            PGPPublicKeyEncryptedData e=(PGPPublicKeyEncryptedData)entry;
            if(e.getAlgorithm()!=PGPPublicKey.RSA_GENERAL||!e.getKeyIdentifier().isWildcard())throw new IOException("Recipient");
        }
        BcPublicKeyDataDecryptorFactory decryptor=new BcPublicKeyDataDecryptorFactory(own.getPrivateKey());
        for(PGPEncryptedData entry:list){
            PGPPublicKeyEncryptedData e=(PGPPublicKeyEncryptedData)entry;
            PGPSessionKey session;
            try{session=e.getSessionKey(decryptor);}catch(PGPException ex){continue;}
            if(session.getAlgorithm()!=SymmetricKeyAlgorithmTags.AES_256)throw new IOException("Cipher");
            byte[] clear;
            try(InputStream data=e.getDataStream(decryptor)){clear=bounded(data,MAX_PACKET);}
            if(f.nextObject()!=null)throw new IOException("Trailing envelope");
            return clear;
        }
        return null;
    }
    static final class Verified {
        final PGPPublicKey key;final byte[] payload;
        Verified(PGPPublicKey k,byte[] p){key=k;payload=p;}
    }
    private static Verified verify(byte[] clear,Collection<PGPPublicKey> keys,int limit)throws Exception{
        PGPObjectFactory f=new PGPObjectFactory(clear,new BcKeyFingerprintCalculator());
        Object first=f.nextObject(),second=f.nextObject();
        if(!(first instanceof PGPOnePassSignatureList)||!(second instanceof PGPLiteralData))return null;
        PGPOnePassSignatureList one=(PGPOnePassSignatureList)first;if(one.size()!=1)return null;
        PGPOnePassSignature header=one.get(0);
        if(header.getHashAlgorithm()!=HashAlgorithmTags.SHA256||header.getSignatureType()!=PGPSignature.BINARY_DOCUMENT)return null;
        byte[] payload=bounded(((PGPLiteralData)second).getInputStream(),limit);
        Object last=f.nextObject();if(!(last instanceof PGPSignatureList)||f.nextObject()!=null)return null;
        PGPSignatureList signatures=(PGPSignatureList)last;if(signatures.size()!=1)return null;
        PGPSignature sig=signatures.get(0);
        if(sig.getKeyID()!=header.getKeyID()||sig.getHashAlgorithm()!=HashAlgorithmTags.SHA256||sig.getSignatureType()!=PGPSignature.BINARY_DOCUMENT)return null;
        for(PGPPublicKey key:keys){
            if(key.getKeyID()!=sig.getKeyID())continue;
            sig.init(new BcPGPContentVerifierBuilderProvider(),key);sig.update(payload);
            if(sig.verify())return new Verified(key,payload);
        }
        return null;
    }
    private byte[] groupCipher(int mode,byte[] nonce,byte[] input)throws Exception{
        Cipher cipher=Cipher.getInstance("AES/GCM/NoPadding");
        cipher.init(mode,new SecretKeySpec(groupKey,"AES"),new GCMParameterSpec(128,nonce));cipher.updateAAD(groupContext);
        return cipher.doFinal(input);
    }
    Message create(String text,long now)throws Exception{return create(text,"",now);}
    Message create(String text,String recipient,long now)throws Exception{
        byte[] body=text.trim().getBytes(StandardCharsets.UTF_8);
        if(body.length<1||body.length>320)throw new IllegalArgumentException("Message too long");
        if(!groupReady())throw new IllegalStateException("Group key required");
        boolean dm=recipient!=null&&!recipient.isEmpty();
        byte[] payload=join(DOMAIN,groupContext,new byte[]{0},random(16),body);
        byte[] inner;
        if(dm){
            PGPPublicKey peer=contacts.get(recipient);
            if(peer==null)throw new IllegalArgumentException("Unknown contact");
            payload=join(DOMAIN,groupContext,new byte[]{1},random(16),peer.getFingerprint(),body);
            inner=join(new byte[]{1},encrypt(signed(payload,direct.pair),Arrays.asList(peer,direct.pair.getPublicKey())));
        }else inner=join(new byte[]{0},signed(payload,own));
        byte[] nonce=random(12);
        return accept(join(nonce,groupCipher(Cipher.ENCRYPT_MODE,nonce,inner)),now);
    }
    Message accept(byte[] packet,long now){
        if(!groupReady()||packet==null||packet.length<100||packet.length>MAX_PACKET)return null;
        expire(now);String wireId=id(packet);if(seen.contains(wireId)||seen.size()>=MAX_SEEN)return null;
        try{
            byte[] inner=groupCipher(Cipher.DECRYPT_MODE,Arrays.copyOf(packet,12),Arrays.copyOfRange(packet,12,packet.length));
            if(inner.length<2||(inner[0]!=0&&inner[0]!=1))return null;
            boolean dm=inner[0]==1;
            byte[] clear=Arrays.copyOfRange(inner,1,inner.length);
            if(dm){
                String opaqueId=id(clear);if(opaqueIds.contains(opaqueId)||opaqueIds.size()>=MAX_SEEN)return null;
                clear=decrypt(clear,direct.pair,2);
                if(clear==null){opaqueIds.add(opaqueId);seen.add(wireId);cache(wireId,packet,now);return null;}
            }
            List<PGPPublicKey> keys=new ArrayList<>(dm?contacts.values():trusted.values());
            keys.add(dm?direct.pair.getPublicKey():own.getPublicKey());
            int offset=DOMAIN.length+32+1+16+(dm?20:0);
            Verified verified=verify(clear,keys,offset+320);
            if(verified==null||verified.payload.length<=offset||!prefix(verified.payload,join(DOMAIN,groupContext,new byte[]{(byte)(dm?1:0)})))return null;
            String contact="";
            if(dm){
                String target=hex(Arrays.copyOfRange(verified.payload,offset-20,offset)),signer=hex(verified.key.getFingerprint());
                if(signer.equals(contactFingerprint())){if(!contacts.containsKey(target))return null;contact=target;}
                else{if(!target.equals(contactFingerprint())||!contacts.containsKey(signer))return null;contact=signer;}
            }
            String text=StandardCharsets.UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(verified.payload,offset,verified.payload.length-offset)).toString();
            if(text.trim().isEmpty())return null;
            String messageId=id(join(verified.key.getFingerprint(),verified.payload));
            if(messageIds.contains(messageId)||messageIds.size()>=MAX_SEEN)return null;
            seen.add(wireId);messageIds.add(messageId);cache(wireId,packet,now);
            Message m=new Message(messageId,text,dm?"":alias(verified.key),contact,dm,now);messages.put(messageId,m);
            while(messages.size()>MAX_MESSAGES)messages.remove(messages.keySet().iterator().next());
            return m;
        }catch(Exception ignored){return null;}
    }
    private void cache(String id,byte[] packet,long now){packets.put(id,new Packet(packet,now));while(packets.size()>MAX_MESSAGES)packets.remove(packets.keySet().iterator().next());}
    private static byte[] bounded(InputStream in,int max) throws IOException {
        ByteArrayOutputStream out=new ByteArrayOutputStream();byte[] buf=new byte[256];int n;
        while((n=in.read(buf))!=-1){if(out.size()+n>max)throw new IOException("Oversize");out.write(buf,0,n);}return out.toByteArray();
    }
    List<byte[]> snapshot(long now){expire(now);List<byte[]> out=new ArrayList<>();for(Packet p:packets.values())out.add(p.bytes.clone());Collections.reverse(out);return out;}
    void clear(){trusted.clear();contacts.clear();contactArmor.clear();packets.clear();messages.clear();seen.clear();messageIds.clear();opaqueIds.clear();if(groupKey!=null)Arrays.fill(groupKey,(byte)0);if(groupContext!=null)Arrays.fill(groupContext,(byte)0);groupKey=groupContext=null;own=null;publicRing=null;direct=null;}
    static final class Encoder {
        final List<byte[]> packets;int index,offset;
        Encoder(List<byte[]> p){packets=p;}
        byte[] next(int limit){
            if(index>=packets.size())return new byte[]{0};
            byte[] p=packets.get(index);boolean first=offset==0;int header=first?3:1,n=Math.min(limit-header,p.length-offset);
            if(n<=0)throw new IllegalArgumentException("MTU");
            byte[] f=new byte[header+n];f[0]=(byte)(first?1:2);
            if(first){f[1]=(byte)(p.length>>8);f[2]=(byte)p.length;}
            System.arraycopy(p,offset,f,header,n);offset+=n;if(offset==p.length){index++;offset=0;}return f;
        }
    }
    static final class Decoder {
        final int maxCount,maxPacket;byte[] packet;int offset,count;boolean ended;
        Decoder(){this(MAX_MESSAGES,MAX_PACKET);}
        Decoder(int count,int size){maxCount=count;maxPacket=size;}
        byte[] add(byte[] f){
            if(ended||f==null||f.length<1||f.length>244)throw new IllegalArgumentException("Frame");
            int type=f[0]&255,header=1;
            if(type==0){if(f.length!=1||packet!=null)throw new IllegalArgumentException("End");ended=true;return null;}
            if(type==1){
                if(packet!=null||f.length<4||count>=maxCount)throw new IllegalArgumentException("Start");
                int length=(f[1]&255)*256+(f[2]&255);if(length<1||length>maxPacket)throw new IllegalArgumentException("Length");
                packet=new byte[length];offset=0;header=3;
            }else if(type!=2||packet==null||f.length<2)throw new IllegalArgumentException("Continuation");
            int n=f.length-header;if(n>packet.length-offset)throw new IllegalArgumentException("Overflow");
            System.arraycopy(f,header,packet,offset,n);offset+=n;
            if(offset==packet.length){byte[] p=packet;packet=null;offset=0;count++;return p;}return null;
        }
    }
}
