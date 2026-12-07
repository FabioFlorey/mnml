package local.pea.preview;

import java.util.*;
import java.nio.charset.StandardCharsets;
import org.bouncycastle.crypto.params.X25519PrivateKeyParameters;

public final class MeshRoomsTest {
    static void check(boolean ok,String message){if(!ok)throw new AssertionError(message);}
    interface Action{void run()throws Exception;}
    static void rejects(Action f,String why)throws Exception{try{f.run();}catch(Exception expected){return;}throw new AssertionError(why);}
    static MeshRooms user()throws Exception{return new MeshRooms();}
    static void touch(MeshRooms a,MeshRooms b)throws Exception{
        a.trust(b.publicKey(),b.fingerprint());b.trust(a.publicKey(),a.fingerprint());
    }
    static void transfer(MeshRooms a,MeshRooms b,long now,long wall,int mtu){
        MeshProtocol.Encoder e=new MeshProtocol.Encoder(a.snapshot(now));
        MeshProtocol.Decoder d=new MeshProtocol.Decoder();
        for(int i=0;i<20000&&!d.ended;i++){
            byte[] frame=e.next(mtu);check(frame.length<=mtu,"frame size");
            byte[] p=d.add(frame);if(p!=null)b.accept(p,now,wall);
        }
        check(d.ended,"transfer complete");
    }
    static MeshRooms.Message msg(MeshRooms r,String room,String text){return r.messages.values().stream().filter(m->m.room.equals(room)&&m.text.equals(text)).findFirst().orElse(null);}
    public static void main(String[] args)throws Exception{
        long n=1000;
        MeshRooms a=user(),b=user(),c=user(),d=user(),relay=user();
        long w=System.currentTimeMillis();
        X25519PrivateKeyParameters sk=new X25519PrivateKeyParameters(MeshProtocol.RANDOM),ck=new X25519PrivateKeyParameters(MeshProtocol.RANDOM);
        byte[] sp=sk.generatePublicKey().getEncoded(),cp=ck.generatePublicKey().getEncoded();
        MeshProtocol.Link server=new MeshProtocol.Link(sk,sp,cp,true),client=new MeshProtocol.Link(ck,sp,cp,false);
        check(Arrays.equals(server.confirmation(true),client.confirmation(true)),"key confirmation");
        check(!Arrays.equals(server.confirmation(true),server.confirmation(false)),"role separation");
        String secret="Unique plaintext not on radio";
        byte[] plaintext=secret.getBytes(StandardCharsets.UTF_8);
        byte[] ciphertext=server.wrap(plaintext);
        check(ciphertext.length==272&&!new String(ciphertext,StandardCharsets.ISO_8859_1).contains(secret),"padded encrypted radio payload");
        check(Arrays.equals(client.unwrap(ciphertext),plaintext),"decryption");
        rejects(()->client.unwrap(ciphertext),"link replay");
        byte[] next=server.wrap(plaintext),bad=next.clone();bad[bad.length-1]^=1;
        rejects(()->client.unwrap(bad),"AEAD tampering");
        check(Arrays.equals(client.unwrap(next),plaintext),"valid frame after tamper");
        check(!Arrays.equals(ciphertext,next),"unique nonce");
        byte[] reverse=client.wrap(plaintext);check(Arrays.equals(server.unwrap(reverse),plaintext),"reverse direction");
        byte[] max=new byte[MeshProtocol.MAX_PACKET],wrapped=server.wrap(max);
        check(wrapped.length==MeshProtocol.MAX_WIRE&&Arrays.equals(client.unwrap(wrapped),max),"maximum frame");
        server.clear();client.clear();rejects(()->server.wrap(plaintext),"closed link cannot encrypt");
        rejects(()->new MeshProtocol.Decoder().add(new byte[]{1,(byte)255,(byte)255,0}),"oversize frame");
        rejects(()->new MeshProtocol.Decoder().add(new byte[]{2,1}),"unexpected continuation");
        check(a.preview(b.publicKey()).equals(b.fingerprint()),"contact key preview");
        rejects(()->a.preview(a.publicKey()),"self contact key");
        MeshRooms.Message pub=a.send("public","Hello everyone",n);
        check(pub!=null&&pub.own&&pub.author.equals(a.username()),"public without touching");
        transfer(a,relay,n+1,w,20);transfer(relay,d,n+2,w,244);
        check(msg(d,"public","Hello everyone")!=null,"public through stranger");
        check(d.contacts().isEmpty(),"public must not create contacts");
        rejects(()->a.send("public","é".repeat(161),n),"UTF-8 byte limit");
        byte[] publicPacket=a.snapshot(n+3).get(0);
        long receivedWall=System.currentTimeMillis();
        check(b.accept(publicPacket,n+3,receivedWall+MeshProtocol.TTL+5000)==null,"expired signed timestamp");
        check(b.accept(publicPacket,n+3,receivedWall-130000)==null,"future signed timestamp");
        check(b.messages.isEmpty(),"invalid timestamp must not publish messages");
        rejects(()->a.send("dm:"+b.fingerprint(),"No trust",n),"unpaired DM");
        rejects(()->a.trust(b.publicKey(),c.fingerprint()),"fingerprint mismatch");
        touch(a,b);touch(a,c);touch(a,d);
        MeshRooms.Message dm=a.send("dm:"+b.fingerprint(),"Only B",n+10);
        check(dm!=null&&dm.own,"sender copy");
        transfer(a,relay,n+11,w,20);transfer(relay,c,n+12,w,244);transfer(relay,b,n+13,w,20);
        check(msg(b,"dm:"+a.fingerprint(),"Only B")!=null,"DM through stranger");
        check(msg(c,"dm:"+a.fingerprint(),"Only B")==null&&relay.messages.size()==1,"private not readable by relay or touched outsider");
        byte[] dmPacket=a.snapshot(n+14).get(0);
        MeshRooms reset=user();
        check(!reset.fingerprint().equals(b.fingerprint())&&!reset.username().equals(b.username())&&reset.contacts().isEmpty()&&reset.groups().isEmpty()&&reset.messages.isEmpty(),"fresh session, no saved identities or rooms");
        check(reset.accept(dmPacket,n+14,w)==null&&reset.messages.isEmpty(),"old private ciphertext unavailable to new session");reset.clear();
        byte[] tampered=dmPacket.clone();tampered[tampered.length-1]^=1;
        check(b.accept(tampered,n+15,w)==null,"tampered DM");
        check(b.accept(dmPacket,n+16,w)==null,"DM replay");
        rejects(()->a.createGroup(Arrays.asList(b.fingerprint(),relay.fingerprint()),n,w),"untouched member group");

        MeshRooms.Group g1=a.createGroup(Collections.emptyList(),n+20,w);
        check(g1.roster.size()==1,"create room before touching anyone");
        String initialId=g1.id;byte[] initialKey=g1.key.clone();
        rejects(()->a.addMember(g1.id,relay.fingerprint(),n+20,w),"untouched member");
        a.addMember(g1.id,b.fingerprint(),n+20,w);
        check(g1.roster.size()==2&&g1.id.equals(initialId)&&Arrays.equals(initialKey,g1.key),"first NFC member retains room identity");
        transfer(a,b,n+20,w,244);
        check(b.invitations().size()==1&&b.invitations().get(0).group.roster.size()==2,"first invitation");
        a.addMember(g1.id,c.fingerprint(),n+20,w);
        check(g1.roster.size()==3&&g1.id.equals(initialId)&&Arrays.equals(initialKey,g1.key),"second NFC member retains room identity");
        Arrays.fill(initialKey,(byte)0);
        MeshRooms.Group g2=a.createGroup(Arrays.asList(c.fingerprint(),d.fingerprint()),n+21,w);
        check(!g1.id.equals(g2.id)&&!Arrays.equals(g1.key,g2.key),"independent group keys");
        MeshRooms.Message before=a.send(g1.id,"Before accept",n+22);
        check(before!=null&&before.own&&!before.author.equals(a.username()),"separate anonymous group signing identity");
        transfer(a,relay,n+23,w,244);
        transfer(relay,b,n+24,w,20);transfer(relay,c,n+25,w,244);transfer(relay,d,n+26,w,244);
        check(b.invitations().size()==1&&b.invitations().get(0).group.id.equals(g1.id)&&b.invitations().get(0).group.roster.size()==3,"only addressed invitation");
        check(c.invitations().size()==2&&d.invitations().size()==1&&d.invitations().get(0).group.id.equals(g2.id),"disjoint invitation access");
        check(relay.invitations().isEmpty()&&relay.groups().isEmpty(),"stranger cannot read invitations");
        check(msg(b,g1.id,"Before accept")==null,"explicit consent");
        b.acceptInvitation(g1.id);c.acceptInvitation(g1.id);c.acceptInvitation(g2.id);d.acceptInvitation(g2.id);
        b.recover(g1.id,n+27);c.recover(g1.id,n+27);
        check(msg(b,g1.id,"Before accept")!=null,"recover encrypted preaccept history");
        rejects(()->b.addMember(g1.id,d.fingerprint(),n+28,w),"only owner can invite");
        a.addMember(g1.id,d.fingerprint(),n+28,w);
        transfer(a,b,n+28,w,244);
        check(b.groups().get(0).roster.size()==4&&b.groups().get(0).id.equals(g1.id),"accepted member gets authenticated membership update");
        // D has not accepted this invitation: membership update does not join it.
        transfer(a,d,n+28,w,244);
        check(d.invitations().stream().anyMatch(i->i.group.id.equals(g1.id))&&d.groups().stream().noneMatch(g->g.id.equals(g1.id)),"new member still consents");
        check(!b.contacts().contains(c.fingerprint()),"host touch does not create reciprocal contact");
        MeshRooms.Message one=b.send(g1.id,"Group one",n+30);
        MeshRooms.Message two=d.send(g2.id,"Group two",n+31);
        transfer(b,relay,n+32,w,244);transfer(d,relay,n+33,w,244);
        transfer(relay,a,n+34,w,20);transfer(relay,c,n+35,w,244);transfer(relay,d,n+36,w,244);
        check(msg(a,g1.id,"Group one")!=null&&msg(c,g1.id,"Group one")!=null,"group one relay");
        check(msg(a,g2.id,"Group two")!=null&&msg(c,g2.id,"Group two")!=null,"group two relay");
        check(msg(d,g1.id,"Group one")==null&&msg(b,g2.id,"Group two")==null,"groups isolated");
        check(!one.author.equals(two.author)&&!one.author.equals(b.username()),"group pseudonyms separate");
        check(relay.messages.size()==1,"relay only public");
        b.leave(g1.id);rejects(()->b.send(g1.id,"Left",n+37),"left group");
        a.removeContact(c.fingerprint());check(a.groups().isEmpty(),"forget contact discards related groups locally");
        rejects(()->a.send("dm:"+c.fingerprint(),"Forgotten",n+38),"removed contact");
        relay.expire(n+100+MeshProtocol.TTL);check(relay.snapshot(n+100+MeshProtocol.TTL).isEmpty(),"expiry");
        check(relay.accept(dmPacket,n+100+MeshProtocol.TTL,w)==null,"old exact replay");
        touch(b,c);
        byte[] image=new byte[MeshRooms.MAX_MEDIA];image[0]=(byte)255;image[1]=(byte)216;image[2]=(byte)255;
        MeshRooms.Content photo=new MeshRooms.Content("",pub.id,"image/jpeg",image);
        MeshRooms.Message picture=b.send("dm:"+c.fingerprint(),photo,n+1000);
        check(picture!=null&&picture.media.length==image.length&&picture.reply.equals(pub.id),"media sender and signed reply");
        byte[] mediaPacket=b.snapshot(n+1001).get(0);
        check(relay.accept(mediaPacket,n+1001,w)==null,"opaque media relay");
        MeshRooms.Message got=c.accept(mediaPacket,n+1002,w);
        check(got!=null&&Arrays.equals(got.media,image)&&got.reply.equals(pub.id)&&got.mime.equals("image/jpeg"),"direct attachment and reply");
        rejects(()->b.send("public",new MeshRooms.Content("","","image/jpeg",new byte[MeshRooms.MAX_MEDIA+1]),n),"oversized attachment");
        rejects(()->b.send("public",new MeshRooms.Content("","","text/html",new byte[]{1}),n),"unsafe MIME");
        byte[] audio=new byte[]{79,103,103,83,1,2,3};
        MeshRooms.Message sound=b.send("public",new MeshRooms.Content("",pub.id,"audio/ogg",audio),n+1003);
        check(sound!=null&&sound.reply.equals(pub.id)&&Arrays.equals(sound.media,audio),"public audio");
        byte[] clip=new byte[]{0x1a,0x45,(byte)0xdf,(byte)0xa3,1,2,3};
        MeshRooms.Message video=c.send(g2.id,new MeshRooms.Content("","","video/webm",clip),n+1004);
        check(video!=null&&Arrays.equals(video.media,clip),"group video");
        MeshRooms bounded=user();
        for(int i=0;i<55;i++)check(bounded.send("public","Bounded "+i,n+2000+i)!=null,"send bounded history fixture");
        check(bounded.messages.size()==MeshProtocol.MAX_MESSAGES,"per-room history bound");
        check(bounded.snapshot(n+2100).size()==MeshRooms.RELAY_PER_CLASS,"public relay bound");
        bounded.clear();
        a.clear();b.clear();c.clear();d.clear();relay.clear();
        System.out.println("PASS: padded AES-GCM radio frames, ephemeral identity rotation, public room, NFC trust, independent direct/group rooms, encrypted invitations, opaque relay, isolation, expiry and replay");
    }
}
