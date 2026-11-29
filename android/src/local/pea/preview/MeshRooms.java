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
    static final UUID SERVICE=UUID.fromString("6d6e6d6c-0005-4d45-5348-000000000002");
    static final int MAX_GROUPS=8, MAX_CONTACTS=7, MAX_BODY=320, MAX_PUBLIC=3500, MAX_HISTORY=256, RELAY_PER_CLASS=24;
    static final String PUBLIC="public";
    private static final byte[] DOMAIN="mnml-rooms-v5\0".getBytes(StandardCharsets.US_ASCII);
    private static final byte PUBLIC_PACKET=1, PRIVATE_PACKET=2, GROUP_PACKET=3;
    private static final byte DIRECT=1, INVITE=2, GROUP=3, OPEN=4;
    private final MeshProtocol identity;
    private final LinkedHashMap<String,PGPPublicKey> contacts=new LinkedHashMap<>();
    private final LinkedHashMap<String,Group> groups=new LinkedHashMap<>();
    private final LinkedHashMap<String,Invitation> invitations=new LinkedHashMap<>();
    private final LinkedHashMap<String,MeshProtocol.Packet> cache=new LinkedHashMap<>();
    private final HashSet<String> seen=new HashSet<>(),signedSeen=new HashSet<>(),retiredGroups=new HashSet<>();
    final LinkedHashMap<String,Message> messages=new LinkedHashMap<>();
    static final class Message {
        final String id,room,author,text;final boolean own;final long received;
        Message(String i,String r,String a,String t,boolean o,long n){id=i;room=r;author=a;text=t;own=o;received=n;}
    }
    static final class Group {
        final String id,owner;final byte[] key;final List<String> roster;final String label; Ed25519PrivateKeyParameters signing=new Ed25519PrivateKeyParameters(MeshProtocol.RANDOM);
        Group(byte[] key,String owner,List<String> members){
            this.key=key.clone();this.owner=owner;roster=Collections.unmodifiableList(new ArrayList<>(members));
            id=MeshProtocol.id(MeshProtocol.join(DOMAIN,key,ascii(owner),ascii(String.join("",roster))));
            label="Group "+id.substring(0,8);
        }
        void clear(){Arrays.fill(key,(byte)0);signing=null;}
    }
    static final class Invitation {
        final Group group;final long received;final String from;
        Invitation(Group g,long n,String f){group=g;received=n;from=f;}
    }
    MeshRooms()throws Exception{identity=new MeshProtocol();}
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
        messages.values().removeIf(m->m.room.equals("dm:"+fp));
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
        return MeshProtocol.join(new byte[]{PRIVATE_PACKET},MeshProtocol.encrypt(MeshProtocol.signed(p,identity.contactIdentity().pair),Collections.singletonList(recipient)));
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
        int count=0;for(MeshProtocol.Packet p:cache.values())if((p.bytes[0]==PUBLIC_PACKET)==isPublic)count++;
        if(count>RELAY_PER_CLASS){
            for(Iterator<Map.Entry<String,MeshProtocol.Packet>> i=cache.entrySet().iterator();i.hasNext();){
                if((i.next().getValue().bytes[0]==PUBLIC_PACKET)==isPublic){i.remove();break;}
            }
        }
    }
    private Message display(String id,String room,String author,String text,boolean own,long now){
        if(!signedSeen.add(id))return null;
        Message m=new Message(id,room,author,text,own,now);messages.put(id,m);
        int count=0;for(Message item:messages.values())if(item.room.equals(room))count++;
        if(count>MeshProtocol.MAX_MESSAGES){
            for(Iterator<Message> i=messages.values().iterator();i.hasNext();)if(i.next().room.equals(room)){i.remove();break;}
        }
        while(messages.size()>MAX_HISTORY)messages.remove(messages.keySet().iterator().next());
        return m;
    }
    Message send(String room,String message,long now)throws Exception{
        expire(now);if(seen.size()>=MeshProtocol.MAX_SEEN||signedSeen.size()>=MeshProtocol.MAX_SEEN)throw new IOException("Session limit");
        byte[] body=message.trim().getBytes(StandardCharsets.UTF_8);text(body,0);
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
            return display(MeshProtocol.id(MeshProtocol.join(identity.contactIdentity().pair.getPublicKey().getFingerprint(),p)),room,"",message.trim(),true,now);
        }
        Group group=groups.get(room);if(group==null)throw new IOException("Unknown group");
        return accept(groupPacket(group,body),now);
    }
    Group createGroup(Collection<String> selected,long now,long wall)throws Exception{
        expire(now);TreeSet<String> roster=new TreeSet<>(selected);
        if(roster.size()<2||roster.size()>MAX_CONTACTS||!contacts.keySet().containsAll(roster)||groups.size()>=MAX_GROUPS)throw new IOException("Select at least two touched contacts");
        if(seen.size()+roster.size()>MeshProtocol.MAX_SEEN)throw new IOException("Session limit");
        roster.add(fingerprint());
        byte[] secret=MeshProtocol.random(32);
        Group g=new Group(secret,fingerprint(),new ArrayList<>(roster));Arrays.fill(secret,(byte)0);
        List<byte[]> packets=new ArrayList<>();
        try{
            byte[] stamp=java.nio.ByteBuffer.allocate(8).putLong(wall).array();
            for(String fp:roster)if(!fp.equals(fingerprint())){
                byte[] p=payload(INVITE,MeshProtocol.join(ascii(fp),stamp,g.key,new byte[]{(byte)roster.size()},ascii(String.join("",roster))));
                byte[] packet=privatePacket(p,contacts.get(fp));
                if(packet.length>MeshProtocol.MAX_PACKET)throw new IOException("Invitation size");
                packets.add(packet);
            }
            groups.put(g.id,g);for(byte[] packet:packets)store(packet,now);return g;
        }catch(Exception e){g.clear();throw e;}
    }
    void acceptInvitation(String id){
        if(groups.size()>=MAX_GROUPS)throw new IllegalStateException("Group limit reached");
        Invitation i=invitations.remove(id);if(i==null)throw new IllegalArgumentException("Unknown invitation");
        groups.put(id,i.group);
    }
    void decline(String id){Invitation i=invitations.remove(id);if(i!=null){i.group.clear();retiredGroups.add(id);}}
    void leave(String id){Group g=groups.remove(id);if(g!=null){g.clear();retiredGroups.add(id);}messages.values().removeIf(m->m.room.equals(id));}
    Message accept(byte[] packet,long now){return accept(packet,now,System.currentTimeMillis());}
    Message accept(byte[] packet,long now,long wall){
        if(packet==null||packet.length<100||packet.length>MeshProtocol.MAX_PACKET)return null;
        expire(now);String wire=MeshProtocol.id(packet);if(seen.contains(wire)||seen.size()>=MeshProtocol.MAX_SEEN)return null;
        try{
            if(packet[0]==PUBLIC_PACKET){
                if(packet.length>MAX_PUBLIC)return null;
                MeshProtocol.Verified v=verifyOpen(part(packet,1,packet.length),offset()+8+MAX_BODY);
                if(v==null||!kind(v.payload,OPEN)||!fresh(v.payload,offset(),wall))return null;
                String value=text(v.payload,offset()+8),id=recordId(v);if(signedSeen.contains(id))return null;
                store(packet,now);return display(id,PUBLIC,MeshProtocol.alias(v.key),value,MeshProtocol.hex(v.key.getFingerprint()).equals(identity.fingerprint()),now);
            }
            if(packet[0]==PRIVATE_PACKET){
                byte[] clear=MeshProtocol.decrypt(part(packet,1,packet.length),identity.contactIdentity().pair,1);
                if(clear==null){store(packet,now);return null;}
                MeshProtocol.Verified v=MeshProtocol.verify(clear,contacts.values(),offset()+40+8+32+1+40*8+MAX_BODY);
                if(v==null||v.payload.length<offset()+40)return null;
                String sender=MeshProtocol.hex(v.key.getFingerprint());
                if(!new String(v.payload,offset(),40,StandardCharsets.US_ASCII).equals(fingerprint()))return null;
                String id=recordId(v);if(signedSeen.contains(id))return null;
                if(kind(v.payload,DIRECT)){
                    if(!fresh(v.payload,offset()+40,wall))return null;
                    String value=text(v.payload,offset()+48);store(packet,now);return display(id,"dm:"+sender,"",value,false,now);
                }
                if(kind(v.payload,INVITE)){
                    int at=offset()+40;if(v.payload.length<at+41)return null;
                    long sent=java.nio.ByteBuffer.wrap(v.payload,at,8).getLong();at+=8;
                    if(sent<wall-MeshProtocol.TTL||sent>wall+120000L)return null;
                    byte[] secret=part(v.payload,at,at+32);at+=32;int count=v.payload[at++]&255;
                    try{
                        if(count<3||count>8||v.payload.length!=at+40*count)return null;
                        List<String> roster=new ArrayList<>();
                        for(int n=0;n<count;n++){String fp=new String(v.payload,at+n*40,40,StandardCharsets.US_ASCII);if(!fp.matches("[a-f0-9]{40}")||(!roster.isEmpty()&&fp.compareTo(roster.get(roster.size()-1))<=0))return null;roster.add(fp);}
                        if(!roster.contains(sender)||!roster.contains(fingerprint()))return null;
                        Group g=new Group(secret,sender,roster);
                        if(retiredGroups.contains(g.id)||groups.containsKey(g.id)||invitations.containsKey(g.id)||invitations.size()>=MAX_GROUPS){g.clear();return null;}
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
                    String value=text(p,offset()+72),id=MeshProtocol.id(MeshProtocol.join(pub,p));if(signedSeen.contains(id))return null;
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
            String id=MeshProtocol.id(p.bytes);seen.remove(id);Message m=accept(p.bytes,p.received);
            if(m!=null&&m.room.equals(room))recovered.add(m);
            seen.add(id);
        }
        expire(now);return recovered;
    }
    void expire(long now){
        cache.values().removeIf(p->now-p.received>=MeshProtocol.TTL);
        messages.values().removeIf(m->now-m.received>=MeshProtocol.TTL);
        for(Invitation i:new ArrayList<>(invitations.values()))if(now-i.received>=MeshProtocol.TTL)decline(i.group.id);
    }
    List<byte[]> snapshot(long now){expire(now);List<byte[]> out=new ArrayList<>();for(MeshProtocol.Packet p:cache.values())out.add(p.bytes.clone());Collections.reverse(out);return out;}
    void clear(){for(Group g:groups.values())g.clear();for(Invitation i:invitations.values())i.group.clear();groups.clear();invitations.clear();contacts.clear();for(MeshProtocol.Packet p:cache.values())Arrays.fill(p.bytes,(byte)0);cache.clear();seen.clear();signedSeen.clear();retiredGroups.clear();messages.clear();identity.clear();}
}
