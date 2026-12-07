package local.pea.preview;

import java.io.*;
import java.nio.charset.StandardCharsets;
import java.security.*;
import java.util.*;
import javax.crypto.Cipher;
import javax.crypto.spec.GCMParameterSpec;
import javax.crypto.spec.SecretKeySpec;
import org.bouncycastle.openpgp.*;
import org.bouncycastle.crypto.params.Ed25519PrivateKeyParameters;
import org.bouncycastle.crypto.params.Ed25519PublicKeyParameters;
import org.bouncycastle.crypto.signers.Ed25519Signer;

/** Multiplexed public, paired direct and temporary group rooms on a single open relay.
 * All identities and room state are volatile; no persistent device identity. */
final class MeshRooms {
    static final UUID SERVICE=UUID.fromString("6d6e6d6c-0007-4d45-5348-000000000002");
    static final int MAX_GROUPS=8, MAX_CONTACTS=7, MAX_BODY=320, MAX_PUBLIC=64512, MAX_HISTORY=256, RELAY_PER_CLASS=24;
    static final String PUBLIC="public";
    static final int MAX_MEDIA=49152, MAX_CONTENT=MAX_MEDIA+33, MAX_MEDIA_HISTORY=524288, MAX_RELAY_BYTES=163840;
    static final String[] MIME={"","image/jpeg","image/png","image/webp","audio/webm","audio/ogg","audio/mp4","audio/mpeg","video/webm","video/mp4","audio/wav"};
    private static final byte[] DOMAIN="mnml-rooms-v7\0".getBytes(StandardCharsets.US_ASCII);
    private static final byte PUBLIC_PACKET=1, PRIVATE_PACKET=2, GROUP_PACKET=3;
    private static final byte DIRECT=1, INVITE=2, GROUP=3, OPEN=4;
    private final MeshProtocol.SessionIdentity identity;
    private final LinkedHashMap<String,PGPPublicKey> contacts=new LinkedHashMap<>();
    private final LinkedHashMap<String,Group> groups=new LinkedHashMap<>();
    private final LinkedHashMap<String,Invitation> invitations=new LinkedHashMap<>();
    private final LinkedHashMap<String,MeshProtocol.Packet> cache=new LinkedHashMap<>();
    private final HashSet<String> seen=new HashSet<>(),signedSeen=new HashSet<>(),retiredGroups=new HashSet<>();
    final LinkedHashMap<String,Message> messages=new LinkedHashMap<>();
    static final class Content {
        final String text,reply,mime;final byte[] media;
        Content(String text,String reply,String mime,byte[] media){this.text=text;this.reply=reply;this.mime=mime;this.media=media;}
        byte[] encode()throws Exception{
            int type=Arrays.asList(MIME).indexOf(mime);
            if(type<0||reply==null||!reply.matches("(?:[a-f0-9]{64})?"))throw new IOException("Invalid attachment");
            byte[] ref=new byte[32];if(!reply.isEmpty())for(int i=0;i<32;i++)ref[i]=(byte)Integer.parseInt(reply.substring(i*2,i*2+2),16);
            byte[] body=type==0?text.getBytes(StandardCharsets.UTF_8):media;
            if(type==0){MeshRooms.text(body,0);if(media!=null)throw new IOException("Content");}
            else if(body==null||body.length<1||body.length>MAX_MEDIA||!matches(type,body))throw new IOException("Invalid attachment");
            return MeshProtocol.join(new byte[]{(byte)type},ref,body);
        }
        static Content decode(byte[] p,int off)throws Exception{
            if(p.length<=off+33||p.length-off>MAX_CONTENT)throw new IOException("Content size");
            int type=p[off]&255;if(type>=MIME.length)throw new IOException("Content type");
            byte[] ref=part(p,off+1,off+33);String reply=MeshProtocol.hex(ref);if(reply.matches("0{64}"))reply="";
            if(type==0)return new Content(MeshRooms.text(p,off+33),reply,"",null);
            byte[] media=part(p,off+33,p.length);if(!matches(type,media))throw new IOException("Invalid attachment");
            return new Content("",reply,MIME[type],media);
        }
        static boolean at(byte[] b,int at,byte... sig){if(b.length<at+sig.length)return false;for(int i=0;i<sig.length;i++)if(b[at+i]!=sig[i])return false;return true;}
        static boolean label(byte[] b,int at,String sig){return at(b,at,ascii(sig));}
        static boolean matches(int type,byte[] b){
            if(b.length>MAX_MEDIA)return false;
            switch(type){
                case 1:return at(b,0,(byte)255,(byte)216,(byte)255);
                case 2:return at(b,0,(byte)137,(byte)80,(byte)78,(byte)71,(byte)13,(byte)10,(byte)26,(byte)10);
                case 3:return label(b,0,"RIFF")&&label(b,8,"WEBP");
                case 4:case 8:return at(b,0,(byte)0x1a,(byte)0x45,(byte)0xdf,(byte)0xa3);
                case 5:return label(b,0,"OggS");
                case 6:case 9:return label(b,4,"ftyp");
                case 7:return label(b,0,"ID3")||b.length>=2&&(b[0]&255)==255&&(b[1]&224)==224;
                case 10:return label(b,0,"RIFF")&&label(b,8,"WAVE");
                default:return false;
            }
        }
    }
    static final class Message {
        final String id,room,author,text,reply,mime;final byte[] media;final boolean own;final long received;
        Message(String i,String r,String a,Content c,boolean o,long n){id=i;room=r;author=a;text=c.text;reply=c.reply;mime=c.mime;media=c.media;own=o;received=n;}
        void clear(){if(media!=null)Arrays.fill(media,(byte)0);}
    }
    static final class Group {
        final String id,owner;final byte[] key;List<String> roster;final String label; Ed25519PrivateKeyParameters signing=new Ed25519PrivateKeyParameters(MeshProtocol.RANDOM);
        Group(byte[] key,String owner,List<String> members){
            this.key=key.clone();this.owner=owner;roster=Collections.unmodifiableList(new ArrayList<>(members));
            id=MeshProtocol.id(MeshProtocol.join(DOMAIN,key,ascii(owner)));
            label="Group "+id.substring(0,8);
        }
        void clear(){Arrays.fill(key,(byte)0);signing=null;}
        void extend(List<String> next){if(next.containsAll(roster)&&next.size()>roster.size())roster=Collections.unmodifiableList(new ArrayList<>(next));}
    }
    static final class Invitation {
        final Group group;final long received;final String from;
        Invitation(Group g,long n,String f){group=g;received=n;from=f;}
    }
    MeshRooms()throws Exception{identity=new MeshProtocol.SessionIdentity();}
    String username(){return identity.username();}
    String fingerprint(){return identity.contactFingerprint();}
    String publicKey()throws IOException{return identity.contactPublicKey();}
    List<String> contacts(){return new ArrayList<>(contacts.keySet());}
    List<Group> groups(){return new ArrayList<>(groups.values());}
    List<Invitation> invitations(){return new ArrayList<>(invitations.values());}
    String preview(String armor)throws Exception{return identity.previewContact(armor);}
    void trust(String armor,String expected)throws Exception{
        PGPPublicKey key=MeshProtocol.parseKey(armor,MeshProtocol.CONTACT_ID,fingerprint());
        String fp=MeshProtocol.hex(key.getFingerprint());
        if(!fp.equals(expected))throw new IllegalArgumentException("Public key changed");
        if(!contacts.containsKey(fp)&&contacts.size()>=MAX_CONTACTS)throw new IllegalArgumentException("Contact limit reached");
        contacts.put(fp,key);
    }
    void removeContact(String fp){
        contacts.remove(fp);
        // Existing groups containing the removed contact must be recreated.
        for(Group g:new ArrayList<>(groups.values()))if(g.roster.contains(fp))leave(g.id);
        for(Invitation i:new ArrayList<>(invitations.values()))if(i.group.roster.contains(fp))decline(i.group.id);
        messages.values().removeIf(m->{if(m.room.equals("dm:"+fp)){m.clear();return true;}return false;});
    }
    private static byte[] ascii(String s){return s.getBytes(StandardCharsets.US_ASCII);}
    private static byte[] part(byte[] p,int a,int b)throws IOException{
        if(a<0||b<a||b>p.length)throw new IOException("Malformed room packet");return Arrays.copyOfRange(p,a,b);
    }
    private static byte[] payload(byte kind,byte[] body){return MeshProtocol.join(DOMAIN,new byte[]{kind},MeshProtocol.random(16),body);}
    private static int offset(){return DOMAIN.length+17;}
    private static byte[] timestamp(){return java.nio.ByteBuffer.allocate(8).putLong(System.currentTimeMillis()).array();}
    private static boolean fresh(byte[] p,int offset,long wall){
        if(p.length<offset+8)return false;
        long sent=java.nio.ByteBuffer.wrap(p,offset,8).getLong();
        return sent>=wall-MeshProtocol.TTL&&sent<=wall+120000L;
    }
    private static boolean kind(byte[] p,byte k){return p.length>=offset()&&MeshProtocol.prefix(p,MeshProtocol.join(DOMAIN,new byte[]{k}));}
    private static byte[] withKey(String armor,byte[] signed)throws IOException{
        byte[] key=ascii(armor);if(key.length>MeshProtocol.MAX_KEY_TEXT)throw new IOException("Key size");
        return MeshProtocol.join(new byte[]{(byte)(key.length>>>8),(byte)key.length},key,signed);
    }
    private static MeshProtocol.Verified verifyOpen(byte[] p,int max)throws Exception{
        if(p.length<3)throw new IOException("Missing key");
        int n=(p[0]&255)*256+(p[1]&255);
        if(n<1||n>MeshProtocol.MAX_KEY_TEXT||n+2>=p.length)throw new IOException("Key size");
        PGPPublicKey key=MeshProtocol.parseKey(new String(p,2,n,StandardCharsets.US_ASCII),MeshProtocol.USER_ID,null);
        return MeshProtocol.verify(part(p,n+2,p.length),Collections.singleton(key),max);
    }
    private static String text(byte[] p,int off)throws Exception{
        if(p.length<=off||p.length-off>MAX_BODY)throw new IOException("Message size");
        String text=StandardCharsets.UTF_8.newDecoder().decode(java.nio.ByteBuffer.wrap(p,off,p.length-off)).toString();
        if(text.trim().isEmpty())throw new IOException("Empty message");return text;
    }
    private static byte[] cipher(Group group,int mode,byte[] nonce,byte[] input)throws Exception{
        Cipher c=Cipher.getInstance("AES/GCM/NoPadding");c.init(mode,new SecretKeySpec(group.key,"AES"),new GCMParameterSpec(128,nonce));
        c.updateAAD(ascii(group.id));return c.doFinal(input);
    }
    private byte[] privatePacket(byte[] p,PGPPublicKey recipient)throws Exception{
        return MeshProtocol.join(new byte[]{PRIVATE_PACKET},MeshProtocol.encrypt(MeshProtocol.signed(p,identity.contactPair()),Collections.singletonList(recipient)));
    }
    private byte[] groupPacket(Group g,byte[] body)throws Exception{
        byte[] p=payload(GROUP,MeshProtocol.join(ascii(g.id),timestamp(),body));
        Ed25519Signer signer=new Ed25519Signer();signer.init(true,g.signing);signer.update(p,0,p.length);
        byte[] clear=MeshProtocol.join(g.signing.generatePublicKey().getEncoded(),signer.generateSignature(),p);
        byte[] nonce=MeshProtocol.random(12);
        return MeshProtocol.join(new byte[]{GROUP_PACKET},nonce,cipher(g,Cipher.ENCRYPT_MODE,nonce,clear));
    }
    private String recordId(MeshProtocol.Verified v){return MeshProtocol.id(MeshProtocol.join(v.key.getFingerprint(),v.payload));}
    private void store(byte[] packet,long now){
        String id=MeshProtocol.id(packet);seen.add(id);cache.put(id,new MeshProtocol.Packet(packet,now));
        boolean isPublic=packet[0]==PUBLIC_PACKET;
        int count=0,bytes=0;for(MeshProtocol.Packet p:cache.values())if((p.bytes[0]==PUBLIC_PACKET)==isPublic){count++;bytes+=p.bytes.length;}
        for(Iterator<MeshProtocol.Packet> i=cache.values().iterator();(count>RELAY_PER_CLASS||bytes>MAX_RELAY_BYTES)&&i.hasNext();){
            MeshProtocol.Packet old=i.next();if((old.bytes[0]==PUBLIC_PACKET)==isPublic){count--;bytes-=old.bytes.length;i.remove();Arrays.fill(old.bytes,(byte)0);}
        }
    }
    private Message display(String id,String room,String author,Content content,boolean own,long now){
        if(!signedSeen.add(id))return null;
        Message m=new Message(id,room,author,content,own,now);messages.put(id,m);
        int count=0;for(Message item:messages.values())if(item.room.equals(room))count++;
        if(count>MeshProtocol.MAX_MESSAGES){
            for(Iterator<Message> i=messages.values().iterator();i.hasNext();){Message old=i.next();if(old.room.equals(room)){old.clear();i.remove();break;}}
        }
        while(messages.size()>MAX_HISTORY){Message old=messages.remove(messages.keySet().iterator().next());old.clear();}
        int total=0;for(Message item:messages.values())if(item.media!=null)total+=item.media.length;
        for(Iterator<Message> i=messages.values().iterator();total>MAX_MEDIA_HISTORY&&i.hasNext();){Message old=i.next();if(old.media!=null){total-=old.media.length;old.clear();i.remove();}}
        return m;
    }
    Message send(String room,String message,long now)throws Exception{return send(room,new Content(message.trim(),"","",null),now);}
    Message send(String room,Content content,long now)throws Exception{
        expire(now);if(seen.size()>=MeshProtocol.MAX_SEEN||signedSeen.size()>=MeshProtocol.MAX_SEEN)throw new IOException("Session limit");
        byte[] body=content.encode();
        if(PUBLIC.equals(room)){
            byte[] p=payload(OPEN,MeshProtocol.join(timestamp(),body)),signed=MeshProtocol.signed(p,identity.ephemeralPair());
            byte[] packet=MeshProtocol.join(new byte[]{PUBLIC_PACKET},withKey(identity.publicKey(),signed));
            return accept(packet,now);
        }
        if(room!=null&&room.startsWith("dm:")){
            String fp=room.substring(3);PGPPublicKey peer=contacts.get(fp);
            if(peer==null)throw new IOException("Unknown touched contact");
            byte[] p=payload(DIRECT,MeshProtocol.join(ascii(fp),timestamp(),body));byte[] packet=privatePacket(p,peer);
            if(packet.length>MeshProtocol.MAX_PACKET)throw new IOException("Packet size");
            store(packet,now);
            return display(MeshProtocol.id(MeshProtocol.join(identity.contactPair().getPublicKey().getFingerprint(),p)),room,"",Content.decode(body,0),true,now);
        }
        Group group=groups.get(room);if(group==null)throw new IOException("Unknown group");
        return accept(groupPacket(group,body),now);
    }
    Group createGroup(Collection<String> selected,long now,long wall)throws Exception{
        expire(now);TreeSet<String> roster=new TreeSet<>(selected);
        if(roster.size()>MAX_CONTACTS||!contacts.keySet().containsAll(roster)||groups.size()>=MAX_GROUPS)throw new IOException("Invalid room members");
        if(seen.size()+roster.size()>MeshProtocol.MAX_SEEN)throw new IOException("Session limit");
        roster.add(fingerprint());
        byte[] secret=MeshProtocol.random(32);
        Group g=new Group(secret,fingerprint(),new ArrayList<>(roster));Arrays.fill(secret,(byte)0);
        try{
            List<byte[]> packets=roomInvitations(g,g.roster,wall);
            groups.put(g.id,g);for(byte[] packet:packets)store(packet,now);return g;
        }catch(Exception e){g.clear();throw e;}
    }
    private List<byte[]> roomInvitations(Group g,List<String> roster,long wall)throws Exception{
        List<byte[]> packets=new ArrayList<>();
        byte[] stamp=java.nio.ByteBuffer.allocate(8).putLong(wall).array();
        for(String fp:roster)if(!fp.equals(fingerprint())){
            PGPPublicKey recipient=contacts.get(fp);if(recipient==null)throw new IOException("Contact missing");
            byte[] p=payload(INVITE,MeshProtocol.join(ascii(fp),stamp,g.key,new byte[]{(byte)roster.size()},ascii(String.join("",roster))));
            byte[] packet=privatePacket(p,recipient);
            if(packet.length>MeshProtocol.MAX_PACKET)throw new IOException("Invitation size");
            packets.add(packet);
        }
        return packets;
    }
    void addMember(String room,String fp,long now,long wall)throws Exception{
        expire(now);Group g=groups.get(room);
        if(g==null||!g.owner.equals(fingerprint())||!contacts.containsKey(fp)||fp.equals(fingerprint()))throw new IOException("Invalid room invitation");
        TreeSet<String> roster=new TreeSet<>(g.roster);roster.add(fp);
        if(roster.size()>MAX_CONTACTS+1||seen.size()+roster.size()>MeshProtocol.MAX_SEEN)throw new IOException("Room limit");
        List<String> next=new ArrayList<>(roster);
        List<byte[]> packets=roomInvitations(g,next,wall);
        g.extend(next);for(byte[] packet:packets)store(packet,now);
    }
    void acceptInvitation(String id){
        if(groups.size()>=MAX_GROUPS)throw new IllegalStateException("Group limit reached");
        Invitation i=invitations.remove(id);if(i==null)throw new IllegalArgumentException("Unknown invitation");
        groups.put(id,i.group);
    }
    void decline(String id){Invitation i=invitations.remove(id);if(i!=null){i.group.clear();retiredGroups.add(id);}}
    void leave(String id){Group g=groups.remove(id);if(g!=null){g.clear();retiredGroups.add(id);}messages.values().removeIf(m->{if(m.room.equals(id)){m.clear();return true;}return false;});}
    Message accept(byte[] packet,long now){return accept(packet,now,System.currentTimeMillis());}
    Message accept(byte[] packet,long now,long wall){
        if(packet==null||packet.length<100||packet.length>MeshProtocol.MAX_PACKET)return null;
        expire(now);String wire=MeshProtocol.id(packet);if(seen.contains(wire)||seen.size()>=MeshProtocol.MAX_SEEN)return null;
        try{
            if(packet[0]==PUBLIC_PACKET){
                if(packet.length>MAX_PUBLIC)return null;
                MeshProtocol.Verified v=verifyOpen(part(packet,1,packet.length),offset()+8+MAX_CONTENT);
                if(v==null||!kind(v.payload,OPEN)||!fresh(v.payload,offset(),wall))return null;
                Content value=Content.decode(v.payload,offset()+8);String id=recordId(v);if(signedSeen.contains(id))return null;
                store(packet,now);return display(id,PUBLIC,MeshProtocol.alias(v.key),value,MeshProtocol.hex(v.key.getFingerprint()).equals(identity.fingerprint()),now);
            }
            if(packet[0]==PRIVATE_PACKET){
                byte[] clear=MeshProtocol.decrypt(part(packet,1,packet.length),identity.contactPair(),1);
                if(clear==null){store(packet,now);return null;}
                MeshProtocol.Verified v=MeshProtocol.verify(clear,contacts.values(),offset()+40+8+MAX_CONTENT+32+1+40*8);
                if(v==null||v.payload.length<offset()+40)return null;
                String sender=MeshProtocol.hex(v.key.getFingerprint());
                if(!new String(v.payload,offset(),40,StandardCharsets.US_ASCII).equals(fingerprint()))return null;
                String id=recordId(v);if(signedSeen.contains(id))return null;
                if(kind(v.payload,DIRECT)){
                    if(!fresh(v.payload,offset()+40,wall))return null;
                    Content value=Content.decode(v.payload,offset()+48);store(packet,now);return display(id,"dm:"+sender,"",value,false,now);
                }
                if(kind(v.payload,INVITE)){
                    int at=offset()+40;if(v.payload.length<at+41)return null;
                    long sent=java.nio.ByteBuffer.wrap(v.payload,at,8).getLong();at+=8;
                    if(sent<wall-MeshProtocol.TTL||sent>wall+120000L)return null;
                    byte[] secret=part(v.payload,at,at+32);at+=32;int count=v.payload[at++]&255;
                    try{
                        if(count<2||count>8||v.payload.length!=at+40*count)return null;
                        List<String> roster=new ArrayList<>();
                        for(int n=0;n<count;n++){String fp=new String(v.payload,at+n*40,40,StandardCharsets.US_ASCII);if(!fp.matches("[a-f0-9]{40}")||(!roster.isEmpty()&&fp.compareTo(roster.get(roster.size()-1))<=0))return null;roster.add(fp);}
                        if(!roster.contains(sender)||!roster.contains(fingerprint()))return null;
                        Group g=new Group(secret,sender,roster);
                        if(retiredGroups.contains(g.id)){g.clear();return null;}
                        Group joined=groups.get(g.id);Invitation pending=invitations.get(g.id);
                        Group existing=joined!=null?joined:pending!=null?pending.group:null;
                        if(existing!=null){
                            if(existing.owner.equals(sender)&&roster.containsAll(existing.roster)){
                                existing.extend(roster);signedSeen.add(id);store(packet,now);
                            }
                            g.clear();return null;
                        }
                        if(invitations.size()>=MAX_GROUPS){g.clear();return null;}
                        signedSeen.add(id);invitations.put(g.id,new Invitation(g,now,sender));store(packet,now);return null;
                    }finally{Arrays.fill(secret,(byte)0);}
                }
                return null;
            }
            if(packet[0]==GROUP_PACKET){
                if(packet.length>MAX_PUBLIC)return null;
                byte[] nonce=part(packet,1,13),body=part(packet,13,packet.length);
                for(Group g:groups.values()){
                    byte[] clear;
                    try{clear=cipher(g,Cipher.DECRYPT_MODE,nonce,body);}catch(GeneralSecurityException ex){continue;}
                    if(clear.length<96+offset()+73)return null;
                    byte[] pub=part(clear,0,32),sig=part(clear,32,96),p=part(clear,96,clear.length);
                    Ed25519Signer verifier=new Ed25519Signer();verifier.init(false,new Ed25519PublicKeyParameters(pub,0));verifier.update(p,0,p.length);
                    if(!verifier.verifySignature(sig)||!kind(p,GROUP)||p.length<offset()+64||!new String(p,offset(),64,StandardCharsets.US_ASCII).equals(g.id)||!fresh(p,offset()+64,wall))return null;
                    Content value=Content.decode(p,offset()+72);String id=MeshProtocol.id(MeshProtocol.join(pub,p));if(signedSeen.contains(id))return null;
                    store(packet,now);return display(id,g.id,"mnml-"+MeshProtocol.id(pub).substring(0,12),value,Arrays.equals(pub,g.signing.generatePublicKey().getEncoded()),now);
                }
                // Opaque group messages can be relayed by nonmembers. Do not mark as seen for display
                // until accepted; a newly accepted group can decode cached packets.
                store(packet,now);return null;
            }
        }catch(Exception ignored){}
        return null;
    }
    List<Message> recover(String room,long now){
        List<Message> recovered=new ArrayList<>();
        for(MeshProtocol.Packet p:new ArrayList<>(cache.values()))if(p.bytes[0]==GROUP_PACKET){
            String id=MeshProtocol.id(p.bytes);seen.remove(id);Message m=accept(p.bytes.clone(),p.received);
            if(m!=null&&m.room.equals(room))recovered.add(m);
            seen.add(id);
        }
        expire(now);return recovered;
    }
    void deleteForMe(String id,String room){
        Message message=messages.get(id);
        if(message!=null&&message.room.equals(room)){messages.remove(id);message.clear();}
    }
    void expire(long now){
        cache.values().removeIf(p->{if(now-p.received>=MeshProtocol.TTL){Arrays.fill(p.bytes,(byte)0);return true;}return false;});
        messages.values().removeIf(m->{if(now-m.received>=MeshProtocol.TTL){m.clear();return true;}return false;});
        for(Invitation i:new ArrayList<>(invitations.values()))if(now-i.received>=MeshProtocol.TTL)decline(i.group.id);
    }
    List<byte[]> snapshot(long now){expire(now);List<byte[]> out=new ArrayList<>();for(MeshProtocol.Packet p:cache.values())out.add(p.bytes.clone());Collections.reverse(out);return out;}
    void clear(){for(Group g:groups.values())g.clear();for(Invitation i:invitations.values())i.group.clear();groups.clear();invitations.clear();contacts.clear();for(MeshProtocol.Packet p:cache.values())Arrays.fill(p.bytes,(byte)0);cache.clear();seen.clear();signedSeen.clear();retiredGroups.clear();for(Message m:messages.values())m.clear();messages.clear();identity.clear();}
}
