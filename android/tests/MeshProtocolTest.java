package local.pea.preview;
import java.util.*;
import org.bouncycastle.crypto.params.X25519PrivateKeyParameters;
public final class MeshProtocolTest {
    static void check(boolean ok,String message){if(!ok)throw new AssertionError(message);}
    interface Action{void run()throws Exception;}
    static void rejects(Action f,String why)throws Exception{
        try{f.run();}catch(Exception expected){return;}throw new AssertionError(why);
    }
    static void exchange(MeshProtocol from,MeshProtocol to,long now,int mtu){
        MeshProtocol.Encoder e=new MeshProtocol.Encoder(from.snapshot(now));
        MeshProtocol.Decoder d=new MeshProtocol.Decoder();
        for(int i=0;i<20000&&!d.ended;i++){
            byte[] f=e.next(mtu);check(f.length<=mtu,"frame length");
            byte[] p=d.add(f);if(p!=null)to.accept(p,now);
        }
        check(d.ended,"transfer complete");
    }
    static void trust(MeshProtocol a,MeshProtocol b)throws Exception{
        check(a.importKey(b.publicKey()).equals(b.fingerprint()),"fingerprint");
    }
    static void contact(MeshProtocol a,MeshProtocol b)throws Exception{
        check(a.previewContact(b.contactPublicKey()).equals(b.contactFingerprint()),"contact preview");
        check(a.importContact(b.contactPublicKey(),b.contactFingerprint()).equals(b.contactFingerprint()),"contact fingerprint");
    }
    public static void main(String[] args)throws Exception{
        long now=1000;
        MeshProtocol.Identity persistent=MeshProtocol.generateIdentity(MeshProtocol.CONTACT_ID);
        byte[] raw=persistent.encode();
        MeshProtocol.Identity restored=MeshProtocol.Identity.decode(raw);Arrays.fill(raw,(byte)0);
        check(restored.fingerprint().equals(persistent.fingerprint()),"persistent key restoration");
        MeshProtocol a=new MeshProtocol(persistent),b=new MeshProtocol(),c=new MeshProtocol(),outsider=new MeshProtocol();
        trust(a,c);trust(c,a);trust(b,a);trust(a,b);trust(b,c);trust(c,b);
        check(a.publicKey().contains("-----BEGIN PGP PUBLIC KEY BLOCK-----"),"armored key");
        trust(a,c);check(a.members()==2,"duplicate import");
        check(a.previewKey(b.publicKey()).equals(b.fingerprint()),"preview");
        rejects(()->a.importKey(b.publicKey(),c.fingerprint()),"Fingerprint mismatch accepted");
        rejects(()->a.importKey(a.publicKey()),"Self key accepted");
        rejects(()->a.importKey(b.contactPublicKey()),"Persistent contact key accepted as group key");
        rejects(()->a.previewContact(b.publicKey()),"Group key accepted as contact");
        rejects(()->a.create("No group",now),"Message before group");
        contact(a,c);contact(c,a);
        check(a.contactKeys().size()==1,"contact export");
        a.createGroup();
        String forB=a.invite(b.fingerprint()),forC=a.invite(c.fingerprint());
        check(forB.length()<1950&&forC.length()<1950,"NFC-size invitation");
        rejects(()->b.acceptInvite(forC),"Invitation accepted by wrong recipient");
        check(b.acceptInvite(forB).equals(a.fingerprint()),"B received signed invitation");
        check(c.acceptInvite(forC).equals(a.fingerprint()),"C received signed invitation");
        rejects(()->b.acceptInvite(forB),"Group replaced without new session");
        rejects(()->a.importKey(outsider.publicKey()),"Roster changed after key generation");
        byte[] nonce=MeshProtocol.random(32),peerNonce=MeshProtocol.random(32),proof=a.prove(nonce,peerNonce,false);
        check(b.verifyProof(nonce,peerNonce,false,proof),"member proof");
        check(!b.verifyProof(nonce,peerNonce,true,proof),"reflection rejected");
        check(!b.verifyProof(MeshProtocol.random(32),peerNonce,false,proof),"replay rejected");
        check(!outsider.verifyProof(nonce,peerNonce,false,proof),"outsider proof rejected");
        X25519PrivateKeyParameters sk=new X25519PrivateKeyParameters(MeshProtocol.RANDOM),ck=new X25519PrivateKeyParameters(MeshProtocol.RANDOM);
        byte[] sp=sk.generatePublicKey().getEncoded(),cp=ck.generatePublicKey().getEncoded();
        MeshProtocol.Link server=new MeshProtocol.Link(sk,sp,cp,true),client=new MeshProtocol.Link(ck,sp,cp,false);
        byte[] msg={1,2,3},wire=server.wrap(msg);
        check(Arrays.equals(client.unwrap(wire),msg),"authenticated link");
        rejects(()->client.unwrap(wire),"link replay");
        byte[] back=client.wrap(msg);back[0]^=1;rejects(()->server.unwrap(back),"link tamper");
        server.clear();client.clear();
        MeshProtocol.Message m=a.create("Ciao, città! "+ "x".repeat(280),now);
        check(m!=null&&m.author.equals(a.username())&&!m.privateMessage,"group message");
        byte[] packet=a.snapshot(now).get(0);
        check(outsider.accept(packet,now)==null&&outsider.snapshot(now).isEmpty(),"group isolation");
        byte[] bad=packet.clone();bad[bad.length-1]^=1;
        check(b.accept(bad,now)==null,"tamper rejection");
        exchange(a,b,now+100,20);check(b.messages.size()==1,"A to B");
        exchange(b,c,now+200,244);check(c.messages.size()==1&&c.messages.get(m.id).text.equals(m.text),"B to C, no A-C contact");
        check(c.messages.get(m.id).author.equals(a.username()),"authenticated random username");
        check(b.accept(packet,now+400)==null,"replay rejection");
        MeshProtocol.Message dm=a.create("Private message to C",c.contactFingerprint(),now+500);
        check(dm!=null&&dm.privateMessage&&dm.contact.equals(c.contactFingerprint()),"private sender copy");
        byte[] privatePacket=a.snapshot(now+500).get(0);
        check(b.accept(privatePacket,now+600)==null&&b.snapshot(now+600).size()==2,"B cannot decrypt but can relay DM");
        exchange(b,c,now+700,20);
        check(c.messages.get(dm.id)!=null&&c.messages.get(dm.id).privateMessage&&c.messages.get(dm.id).contact.equals(a.contactFingerprint()),"C decrypted and authenticated direct message");
        check(c.accept(privatePacket,now+800)==null,"private replay");
        check(b.messages.size()==1,"private text hidden from intermediary");
        rejects(()->b.create("Unknown",c.contactFingerprint(),now),"untrusted contact send");
        b.expire(now+600+MeshProtocol.TTL);check(b.messages.isEmpty()&&b.snapshot(now+600+MeshProtocol.TTL).isEmpty(),"Local expiry");
        check(b.accept(packet,now+MeshProtocol.TTL+800)==null,"replay after expiry rejected");
        MeshProtocol newSession=new MeshProtocol(restored);check(newSession.contactFingerprint().equals(a.contactFingerprint())&&!newSession.username().equals(a.username()),"stable identity and rotated alias");
        check(newSession.accept(packet,now)==null,"old group unreadable after session change");
        rejects(()->new MeshProtocol.Decoder().add(new byte[]{1,(byte)255,(byte)255,0}),"Oversize frame");
        rejects(()->new MeshProtocol.Decoder().add(new byte[]{2,1}),"Unexpected continuation");
        rejects(()->a.create("é".repeat(161),now),"UTF8 byte limit");
        for(int i=0;i<55;i++)check(a.create("Message "+i,now+1000+i)!=null,"send cache fixture");
        check(a.snapshot(now+1100).size()==48&&a.messages.size()==48,"bounded relay and chat caches");
        a.clear();b.clear();c.clear();outsider.clear();newSession.clear();
        System.out.println("PASS: persistent contact identity, separate ephemeral aliases, encrypted roster-bound group invitations, group AEAD, private OpenPGP, opaque DM relay, tamper rejection, proofs, framing, replay, expiry, cache limits");
    }
}
