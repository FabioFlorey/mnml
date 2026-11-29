package local.pea.preview;
import android.Manifest;
import android.bluetooth.*;
import android.bluetooth.le.*;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.*;
import org.json.*;
import org.bouncycastle.crypto.params.X25519PrivateKeyParameters;
import java.util.*;

final class MeshRadio {
    interface Callback {void update(JSONObject value);}
    private static final UUID PIPE=UUID.fromString("6d6e6d6c-0003-4d45-5348-000000000003"), AUTH=UUID.fromString("6d6e6d6c-0003-4d45-5348-000000000004");
    private final Context context;
    private final Handler main=new Handler(Looper.getMainLooper());
    private Session active;
    private final MeshIdentityStore identityStore;
    private MeshProtocol prepared;
    private Callback callback;
    private long generation,preparedAt,backgroundSince=-1;
    private static final long SETUP_BACKGROUND_LIMIT=300000L;
    private boolean generating;
    MeshRadio(Context c){context=c;identityStore=new MeshIdentityStore(c);}
    String[] permissions(){return Build.VERSION.SDK_INT>=31?new String[]{Manifest.permission.BLUETOOTH_SCAN,Manifest.permission.BLUETOOTH_ADVERTISE,Manifest.permission.BLUETOOTH_CONNECT}:new String[]{Manifest.permission.ACCESS_FINE_LOCATION};}
    boolean allowed(){for(String p:permissions())if(context.checkSelfPermission(p)!=PackageManager.PERMISSION_GRANTED)return false;return true;}
    static void put(JSONObject o,String k,Object v){try{o.put(k,v);}catch(JSONException e){throw new IllegalStateException(e);}}
    private void update(String state,boolean done){Callback cb=callback;if(cb==null)return;JSONObject o=new JSONObject();put(o,"state",state);put(o,"done",done);cb.update(o);}
    private void fail(String state){Callback cb=callback;stop();if(cb!=null){JSONObject o=new JSONObject();put(o,"state",state);put(o,"done",true);cb.update(o);}}
    void prepare(Callback cb){
        if(generating){JSONObject o=new JSONObject();put(o,"state","Try again shortly");put(o,"done",true);cb.update(o);return;}
        stop();callback=cb;final long request=generation;generating=true;
        update("Generating ephemeral key…",false);
        new Thread(()->{
            MeshProtocol p=null;try{
                p=new MeshProtocol(identityStore.loadIdentity());
                for(String contact:identityStore.loadContacts())p.loadContact(contact);
            }catch(Exception e){if(p!=null)p.clear();p=null;}
            final MeshProtocol result=p;
            main.post(()->{
                generating=false;
                if(generation!=request){if(result!=null)result.clear();return;}
                if(result==null){fail("Unable to load or generate identity");return;}
                prepared=result;preparedAt=SystemClock.elapsedRealtime();
                try{
                    JSONObject o=new JSONObject();put(o,"publicKey",result.publicKey());put(o,"fingerprint",result.fingerprint());put(o,"username",result.username());put(o,"contactKey",result.contactPublicKey());put(o,"contactFingerprint",result.contactFingerprint());state(o,result);put(o,"state","Exchange public keys");cb.update(o);
                    main.postDelayed(()->{if(generation==request)fail("Session expired. Create a new key.");},MeshProtocol.SESSION_TTL);
                }catch(Exception e){fail("Unable to generate public key");}
            });
        },"mnml-ephemeral-key").start();
    }
    boolean canExchange(){return prepared!=null&&active==null&&backgroundSince<0&&SystemClock.elapsedRealtime()-preparedAt<MeshProtocol.SESSION_TTL;}
    /** Setup can survive a brief app switch for text exchange; an active radio/chat never does. */
    void background(){
        if(active!=null||prepared==null){stop();return;}
        if(backgroundSince>=0)return;
        backgroundSince=SystemClock.elapsedRealtime();
        final long request=generation,pausedAt=backgroundSince;
        main.postDelayed(()->{if(generation==request&&backgroundSince==pausedAt)stop();},SETUP_BACKGROUND_LIMIT);
    }
    boolean foreground(){
        long now=SystemClock.elapsedRealtime();
        if(prepared!=null&&(now-preparedAt>=MeshProtocol.SESSION_TTL||backgroundSince>=0&&now-backgroundSince>=SETUP_BACKGROUND_LIMIT))stop();
        backgroundSince=-1;
        return prepared!=null;
    }
    String shareText(String type,String recipient){
        if(!canExchange())return "";
        try{
            if("group".equals(type))return prepared.publicKey();
            if("contact".equals(type))return prepared.contactPublicKey();
            if("invite".equals(type))return prepared.invite(recipient);
        }catch(Exception ignored){}
        return "";
    }
    private static void state(JSONObject o,MeshProtocol protocol){
        put(o,"members",protocol.members());put(o,"memberKeys",new JSONArray(protocol.memberFingerprints()));
        put(o,"contacts",new JSONArray(protocol.contactFingerprints()));put(o,"groupReady",protocol.groupReady());put(o,"host",protocol.isHost());
    }
    void createGroup(){
        if(!canExchange())return;
        try{prepared.createGroup();JSONObject o=new JSONObject();state(o,prepared);put(o,"state","Group key created. Share invitations.");callback.update(o);}
        catch(Exception e){update("Unable to create group key",false);}
    }
    void invitation(String recipient){
        if(!canExchange())return;
        try{JSONObject o=new JSONObject();put(o,"invite",prepared.invite(recipient));put(o,"inviteRecipient",recipient);put(o,"state","Group invitation ready");callback.update(o);}
        catch(Exception e){update("Unable to create invitation",false);}
    }
    void acceptInvitation(String text){
        if(!canExchange())return;
        try{String fp=prepared.acceptInvite(text);JSONObject o=new JSONObject();state(o,prepared);put(o,"invitedBy",fp);put(o,"state","Group invitation accepted");callback.update(o);}
        catch(Exception e){update("Invalid invitation or group roster mismatch",false);}
    }
    void removeContact(String fp){
        if(!canExchange())return;
        try{
            List<String> old=prepared.contactKeys();prepared.removeContact(fp);
            try{identityStore.saveContacts(prepared.contactKeys());}catch(Exception e){for(String key:old)prepared.loadContact(key);throw e;}
            JSONObject o=new JSONObject();state(o,prepared);put(o,"state","Contact removed");callback.update(o);
        }catch(Exception e){update("Unable to save contacts",false);}
    }
    void previewKey(String type,String key,int request){
        if(!canExchange())return;
        JSONObject o=new JSONObject();put(o,"previewRequest",request);put(o,"keyType",type);
        try{put(o,"preview","contact".equals(type)?prepared.previewContact(key):prepared.previewKey(key));put(o,"state","Compare the fingerprint before trusting.");}
        catch(Exception e){put(o,"preview","");put(o,"state",e instanceof IllegalArgumentException?e.getMessage():"Invalid public key");}
        callback.update(o);
    }
    void importKey(String type,String key,String fingerprint){
        if(!canExchange()||fingerprint==null||!fingerprint.matches("[a-f0-9]{40}"))return;
        try{
            String fp;
            if("contact".equals(type)){
                List<String> old=prepared.contactKeys();boolean existed=prepared.contactFingerprints().contains(fingerprint);
                fp=prepared.importContact(key,fingerprint);
                try{identityStore.saveContacts(prepared.contactKeys());}
                catch(Exception e){if(!existed)prepared.removeContact(fp);for(String prior:old)prepared.loadContact(prior);update("Unable to save contacts",false);return;}
            }else if("group".equals(type))fp=prepared.importKey(key,fingerprint);
            else return;
            JSONObject o=new JSONObject();state(o,prepared);put(o,"imported",fp);put(o,"keyType",type);put(o,"state","Public key trusted");callback.update(o);
        }catch(Exception e){update(e instanceof IllegalArgumentException?e.getMessage():"Invalid public key",false);}
    }
    void start(){
        if(!canExchange())return;
        if(prepared.members()<1||!prepared.groupReady()){update("Group key required",false);return;}
        if(!allowed()){update("Permission required",false);return;}
        try{
            if(Build.VERSION.SDK_INT<31){
                android.location.LocationManager location=context.getSystemService(android.location.LocationManager.class);
                if(location!=null&&!location.isLocationEnabled()){update("Enable location for Bluetooth discovery",false);return;}
            }
            BluetoothManager manager=context.getSystemService(BluetoothManager.class);
            BluetoothAdapter adapter=manager==null?null:manager.getAdapter();
            if(adapter==null||!adapter.isEnabled()){update("Enable Bluetooth",false);return;}
            if(adapter.getBluetoothLeScanner()==null||adapter.getBluetoothLeAdvertiser()==null){update("Bluetooth LE unavailable",false);return;}
            Session s=new Session(manager,adapter,prepared);active=s;s.begin();
        }catch(Exception e){fail("Unable to start communicator");}
    }
    void stop(){generation++;backgroundSince=-1;Session s=active;active=null;if(s!=null)s.close();if(prepared!=null)prepared.clear();prepared=null;callback=null;}
    void send(String text,String recipient){Session s=active;if(s==null||!s.ready||text==null||text.length()>320)return;try{
        MeshProtocol.Message m=s.protocol.create(text,recipient,SystemClock.elapsedRealtime());
        if(m==null){s.status("Room message limit reached");return;}s.message(m,true);s.status("Message queued");
    }catch(Exception e){s.status("Unable to send message");}}
    private final class Session {
        final BluetoothManager manager;final BluetoothAdapter adapter;final MeshProtocol protocol;
        final BluetoothLeScanner scanner;final BluetoothLeAdvertiser advertiser;
        final LinkedHashMap<BluetoothDevice,Long> nearby=new LinkedHashMap<>(),retry=new LinkedHashMap<>();
        final HashMap<BluetoothDevice,Inbound> inbound=new HashMap<>();
        BluetoothGattServer server;BluetoothGatt client;BluetoothGattCharacteristic characteristic,authPipe,messagePipe;
        MeshProtocol.Encoder outgoing;MeshProtocol.Decoder incoming;
        final HashSet<String> remotePackets=new HashSet<>();
        byte[] challenge,clientNonce,authReceived;int phase;X25519PrivateKeyParameters clientEphemeral;MeshProtocol.Link link;
        boolean ready,closed;int payload=20;long clientSince,clientProgress,started=SystemClock.elapsedRealtime();
        final class Inbound {
            final long since=SystemClock.elapsedRealtime();long progress=since;
            final X25519PrivateKeyParameters ephemeral=new X25519PrivateKeyParameters(MeshProtocol.RANDOM);
            final byte[] challenge=ephemeral.generatePublicKey().getEncoded();
            MeshProtocol.Link link;
            final MeshProtocol.Decoder authDecoder=new MeshProtocol.Decoder(1,MeshProtocol.NONCE+MeshProtocol.PROOF),decoder=new MeshProtocol.Decoder(MeshProtocol.MAX_MESSAGES,MeshProtocol.MAX_WIRE);
            MeshProtocol.Encoder authEncoder=new MeshProtocol.Encoder(Collections.singletonList(challenge)),encoder;
            byte[] clientProof;int phase,mtu=20;
            boolean authorized(){return phase==3;}
        }
        Session(BluetoothManager m,BluetoothAdapter a,MeshProtocol p){manager=m;adapter=a;protocol=p;scanner=a.getBluetoothLeScanner();advertiser=a.getBluetoothLeAdvertiser();}
        boolean live(){return active==this&&!closed;}
        void post(Runnable r){main.post(()->{if(live())try{r.run();}catch(RuntimeException e){fail("Bluetooth connection interrupted");}});}
        void status(String state){if(!live()||callback==null)return;JSONObject o=new JSONObject();put(o,"state",state);put(o,"members",protocol.members());put(o,"ready",ready);put(o,"starting",!ready);callback.update(o);}
        void message(MeshProtocol.Message m,boolean own){if(!live()||callback==null)return;JSONObject o=new JSONObject();put(o,"id",m.id);put(o,"text",m.text);put(o,"author",m.author);put(o,"privateMessage",m.privateMessage);if(m.privateMessage)put(o,"contact",m.contact);put(o,"time",System.currentTimeMillis());put(o,"own",own);callback.update(o);}
        void receive(byte[] p){if(p!=null){MeshProtocol.Message m=protocol.accept(p,SystemClock.elapsedRealtime());if(m!=null)message(m,false);}}
        void fail(String state){if(live())MeshRadio.this.fail(state);}
        void begin(){
            server=manager.openGattServer(context,serverCallback);if(server==null){fail("Bluetooth LE unavailable");return;}
            BluetoothGattService svc=new BluetoothGattService(MeshProtocol.SERVICE,BluetoothGattService.SERVICE_TYPE_PRIMARY);
            for(UUID uuid:new UUID[]{AUTH,PIPE})svc.addCharacteristic(new BluetoothGattCharacteristic(uuid,BluetoothGattCharacteristic.PROPERTY_READ|BluetoothGattCharacteristic.PROPERTY_WRITE,BluetoothGattCharacteristic.PERMISSION_READ|BluetoothGattCharacteristic.PERMISSION_WRITE));
            if(!server.addService(svc)){fail("Bluetooth LE unavailable");return;}
            status("Connecting…");main.postDelayed(tick,1000);
        }
        final AdvertiseCallback adCallback=new AdvertiseCallback(){
            @Override public void onStartSuccess(AdvertiseSettings settings){post(()->{ready=true;status("Room active");});}
            @Override public void onStartFailure(int errorCode){post(()->fail("Bluetooth advertising unavailable"));}
        };
        final ScanCallback scanCallback=new ScanCallback(){
            @Override public void onScanResult(int type,ScanResult result){post(()->{nearby.put(result.getDevice(),SystemClock.elapsedRealtime());while(nearby.size()>32)nearby.remove(nearby.keySet().iterator().next());});}
            @Override public void onScanFailed(int code){post(()->fail("Bluetooth discovery unavailable"));}
        };
        final BluetoothGattServerCallback serverCallback=new BluetoothGattServerCallback(){
            @Override public void onServiceAdded(int status,BluetoothGattService service){post(()->{
                if(status!=BluetoothGatt.GATT_SUCCESS){fail("Bluetooth LE unavailable");return;}
                advertiser.startAdvertising(new AdvertiseSettings.Builder().setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_POWER).setConnectable(true).setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM).build(),new AdvertiseData.Builder().setIncludeDeviceName(false).setIncludeTxPowerLevel(false).addServiceUuid(new ParcelUuid(MeshProtocol.SERVICE)).build(),adCallback);
                scanner.startScan(Collections.singletonList(new ScanFilter.Builder().setServiceUuid(new ParcelUuid(MeshProtocol.SERVICE)).build()),new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_BALANCED).build(),scanCallback);
            });}
            @Override public void onConnectionStateChange(BluetoothDevice d,int status,int state){post(()->{
                if(state==BluetoothProfile.STATE_CONNECTED&&status==BluetoothGatt.GATT_SUCCESS){
                    int pending=0;for(Inbound p:inbound.values())if(!p.authorized())pending++;
                    if(inbound.size()>=4||pending>=2){server.cancelConnection(d);return;}inbound.put(d,new Inbound());
                }else if(state==BluetoothProfile.STATE_DISCONNECTED){Inbound p=inbound.remove(d);if(p!=null&&p.link!=null)p.link.clear();}
            });}
            @Override public void onMtuChanged(BluetoothDevice d,int mtu){post(()->{Inbound p=inbound.get(d);if(p!=null)p.mtu=Math.max(20,Math.min(244,mtu-3));});}
            @Override public void onCharacteristicReadRequest(BluetoothDevice d,int id,int offset,BluetoothGattCharacteristic c){post(()->{
                Inbound p=inbound.get(d);byte[] frame=null;
                if(p!=null&&offset==0){
                    if(AUTH.equals(c.getUuid())&&(p.phase==0||p.phase==2)){frame=p.authEncoder.next(p.mtu);if(frame[0]==0)p.phase++;}
                    else if(PIPE.equals(c.getUuid())&&p.authorized()){
                        try{if(p.encoder==null)p.encoder=new MeshProtocol.Encoder(p.link.wrap(protocol.snapshot(SystemClock.elapsedRealtime())));frame=p.encoder.next(p.mtu);}catch(Exception ignored){}
                    }
                }
                if(frame==null){server.sendResponse(d,id,BluetoothGatt.GATT_FAILURE,offset,null);server.cancelConnection(d);}
                else{p.progress=SystemClock.elapsedRealtime();server.sendResponse(d,id,BluetoothGatt.GATT_SUCCESS,0,frame);}
            });}
            @Override public void onCharacteristicWriteRequest(BluetoothDevice d,int id,BluetoothGattCharacteristic c,boolean prepared,boolean response,int offset,byte[] value){
                byte[] f=value==null?null:value.clone();post(()->{
                    Inbound p=inbound.get(d);boolean ok=false;
                    if(p!=null&&!prepared&&response&&offset==0)try{
                        if(AUTH.equals(c.getUuid())&&p.phase==1){
                            byte[] proof=p.authDecoder.add(f);if(proof!=null)p.clientProof=proof;
                            if(p.authDecoder.ended){
                                if(p.clientProof==null||p.clientProof.length!=MeshProtocol.NONCE+MeshProtocol.PROOF)throw new IllegalArgumentException("Proof");
                                byte[] nonce=Arrays.copyOf(p.clientProof,MeshProtocol.NONCE);
                                if(!protocol.verifyProof(p.challenge,nonce,false,Arrays.copyOfRange(p.clientProof,MeshProtocol.NONCE,p.clientProof.length)))throw new IllegalArgumentException("Proof");
                                int authorized=0;for(Inbound other:inbound.values())if(other.phase>=2)authorized++;
                                if(authorized>=2)throw new IllegalArgumentException("Busy");
                                p.link=new MeshProtocol.Link(p.ephemeral,p.challenge,nonce,true);
                                p.authEncoder=new MeshProtocol.Encoder(Collections.singletonList(protocol.prove(p.challenge,nonce,true)));p.phase=2;
                            }
                            ok=true;
                        }else if(PIPE.equals(c.getUuid())&&p.authorized()){byte[] wire=p.decoder.add(f);if(wire!=null)receive(p.link.unwrap(wire));ok=true;}
                    }catch(Exception ignored){}
                    if(response)server.sendResponse(d,id,ok?BluetoothGatt.GATT_SUCCESS:BluetoothGatt.GATT_FAILURE,0,null);
                    if(ok)p.progress=SystemClock.elapsedRealtime();else server.cancelConnection(d);
                    if(ok&&p.decoder.ended)server.cancelConnection(d);
                });
            }
        };
        final Runnable tick=new Runnable(){@Override public void run(){
            if(!live())return;
            try{
                if(!adapter.isEnabled()){fail("Enable Bluetooth");return;}
                long now=SystemClock.elapsedRealtime();protocol.expire(now);
                if(!ready&&now-started>12000){fail("Bluetooth advertising unavailable");return;}
                nearby.values().removeIf(t->now-t>25000);retry.values().removeIf(t->now-t>90000);
                for(BluetoothDevice d:new ArrayList<>(inbound.keySet())){
                    Inbound p=inbound.get(d);if(now-p.since>(p.authorized()?60000:10000)||now-p.progress>8000){inbound.remove(d);if(p.link!=null)p.link.clear();server.cancelConnection(d);}
                }
                if(client!=null&&(now-clientSince>(phase>=3?60000:12000)||now-clientProgress>8000))disconnect();
                if(ready&&client==null){
                    BluetoothDevice best=null;long oldest=Long.MAX_VALUE;
                    for(BluetoothDevice d:nearby.keySet()){long last=retry.getOrDefault(d,-60000L);if(!inbound.containsKey(d)&&now-last>15000&&last<oldest){best=d;oldest=last;}}
                    if(best!=null){retry.put(best,now);while(retry.size()>32)retry.remove(retry.keySet().iterator().next());clientSince=clientProgress=now;payload=20;phase=0;client=best.connectGatt(context,false,clientCallback,BluetoothDevice.TRANSPORT_LE);}
                }
                status(ready?"Room active":"Connecting…");main.postDelayed(this,1500+MeshProtocol.RANDOM.nextInt(1500));
            }catch(RuntimeException e){fail("Bluetooth connection interrupted");}
        }};
        void disconnect(){BluetoothGatt g=client;client=null;characteristic=authPipe=messagePipe=null;outgoing=null;incoming=null;remotePackets.clear();challenge=clientNonce=authReceived=null;clientEphemeral=null;if(link!=null)link.clear();link=null;phase=0;if(g!=null){try{g.disconnect();}catch(RuntimeException ignored){}try{g.close();}catch(RuntimeException ignored){}}}
        void read(){if(client==null||!client.readCharacteristic(characteristic))disconnect();}
        void write(){
            if(client==null||outgoing==null)return;
            byte[] f=outgoing.next(payload);characteristic.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);characteristic.setValue(f);
            if(!client.writeCharacteristic(characteristic))disconnect();else if(f[0]==0)outgoing=null;
        }
        void handleRead(BluetoothGatt g,byte[] f,int status){post(()->{
            if(g!=client)return;if(status!=BluetoothGatt.GATT_SUCCESS){disconnect();return;}clientProgress=SystemClock.elapsedRealtime();
            try{
                byte[] packet=incoming.add(f);
                if(phase==0||phase==2){
                    if(packet!=null)authReceived=packet;if(!incoming.ended){read();return;}
                    if(phase==0){
                        if(authReceived==null||authReceived.length!=MeshProtocol.NONCE){disconnect();return;}
                        challenge=authReceived;clientEphemeral=new X25519PrivateKeyParameters(MeshProtocol.RANDOM);clientNonce=clientEphemeral.generatePublicKey().getEncoded();
                        byte[] signature=protocol.prove(challenge,clientNonce,false),proof=new byte[MeshProtocol.NONCE+signature.length];
                        System.arraycopy(clientNonce,0,proof,0,MeshProtocol.NONCE);System.arraycopy(signature,0,proof,MeshProtocol.NONCE,signature.length);
                        phase=1;outgoing=new MeshProtocol.Encoder(Collections.singletonList(proof));write();
                    }else{
                        if(!protocol.verifyProof(challenge,clientNonce,true,authReceived)){disconnect();return;}
                        link=new MeshProtocol.Link(clientEphemeral,challenge,clientNonce,false);clientEphemeral=null;
                        phase=3;characteristic=messagePipe;incoming=new MeshProtocol.Decoder(MeshProtocol.MAX_MESSAGES,MeshProtocol.MAX_WIRE);read();
                    }
                }else if(phase==3){
                    if(packet!=null){packet=link.unwrap(packet);remotePackets.add(MeshProtocol.id(packet));receive(packet);}
                    if(incoming.ended){List<byte[]> packets=protocol.snapshot(SystemClock.elapsedRealtime());packets.removeIf(p->remotePackets.contains(MeshProtocol.id(p)));phase=4;outgoing=new MeshProtocol.Encoder(link.wrap(packets));write();}else read();
                }else disconnect();
            }catch(Exception e){disconnect();}
        });}
        final BluetoothGattCallback clientCallback=new BluetoothGattCallback(){
            @Override public void onConnectionStateChange(BluetoothGatt g,int status,int state){post(()->{
                if(g!=client)return;if(status!=BluetoothGatt.GATT_SUCCESS||state==BluetoothProfile.STATE_DISCONNECTED){disconnect();return;}
                if(state==BluetoothProfile.STATE_CONNECTED){clientProgress=SystemClock.elapsedRealtime();if(!g.requestMtu(247)&&!g.discoverServices())disconnect();}
            });}
            @Override public void onMtuChanged(BluetoothGatt g,int mtu,int status){post(()->{if(g!=client)return;clientProgress=SystemClock.elapsedRealtime();if(status==BluetoothGatt.GATT_SUCCESS)payload=Math.max(20,Math.min(244,mtu-3));if(!g.discoverServices())disconnect();});}
            @Override public void onServicesDiscovered(BluetoothGatt g,int status){post(()->{
                if(g!=client)return;BluetoothGattService svc=g.getService(MeshProtocol.SERVICE);authPipe=svc==null?null:svc.getCharacteristic(AUTH);messagePipe=svc==null?null:svc.getCharacteristic(PIPE);
                if(status!=BluetoothGatt.GATT_SUCCESS||authPipe==null||messagePipe==null){disconnect();return;}clientProgress=SystemClock.elapsedRealtime();characteristic=authPipe;incoming=new MeshProtocol.Decoder(1,MeshProtocol.NONCE);read();
            });}
            @Override public void onCharacteristicRead(BluetoothGatt g,BluetoothGattCharacteristic c,int status){byte[] f=c.getValue();handleRead(g,f==null?null:f.clone(),status);}
            @Override public void onCharacteristicRead(BluetoothGatt g,BluetoothGattCharacteristic c,byte[] value,int status){handleRead(g,value==null?null:value.clone(),status);}
            @Override public void onCharacteristicWrite(BluetoothGatt g,BluetoothGattCharacteristic c,int status){post(()->{
                if(g!=client)return;if(status!=BluetoothGatt.GATT_SUCCESS){disconnect();return;}clientProgress=SystemClock.elapsedRealtime();
                if(outgoing!=null){write();return;}
                if(phase==1){phase=2;authReceived=null;incoming=new MeshProtocol.Decoder(1,MeshProtocol.PROOF);read();}else disconnect();
            });}
        };
        void close(){
            closed=true;ready=false;main.removeCallbacks(tick);disconnect();
            try{scanner.stopScan(scanCallback);}catch(RuntimeException ignored){}try{advertiser.stopAdvertising(adCallback);}catch(RuntimeException ignored){}
            if(server!=null){for(BluetoothDevice d:inbound.keySet())try{server.cancelConnection(d);}catch(RuntimeException ignored){}try{server.close();}catch(RuntimeException ignored){}server=null;}
            for(Inbound p:inbound.values())if(p.link!=null)p.link.clear();inbound.clear();nearby.clear();retry.clear();outgoing=null;incoming=null;
        }
    }
}
