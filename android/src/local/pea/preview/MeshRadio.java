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
    private static final UUID PIPE=UUID.fromString("6d6e6d6c-0007-4d45-5348-000000000003"), AUTH=UUID.fromString("6d6e6d6c-0007-4d45-5348-000000000004");
    private final Context context;
    private final Handler main=new Handler(Looper.getMainLooper());
    private Session active;
    private final boolean legacyRemoved;
    private MeshRooms prepared;
    private String tappedKey="",tappedFingerprint="";
    private long tappedAt;
    private Callback callback;
    private long generation,preparedAt;
    private boolean generating;
    MeshRadio(Context c){context=c;legacyRemoved=MeshIdentityStore.purgeLegacy(c);}
    String[] permissions(){return Build.VERSION.SDK_INT>=31?new String[]{Manifest.permission.BLUETOOTH_SCAN,Manifest.permission.BLUETOOTH_ADVERTISE,Manifest.permission.BLUETOOTH_CONNECT}:new String[]{Manifest.permission.ACCESS_FINE_LOCATION};}
    boolean allowed(){for(String p:permissions())if(context.checkSelfPermission(p)!=PackageManager.PERMISSION_GRANTED)return false;return true;}
    String bluetoothState(){
        if(!allowed())return "permission";
        try{
            BluetoothManager m=context.getSystemService(BluetoothManager.class);
            BluetoothAdapter a=m==null?null:m.getAdapter();
            return a==null?"unavailable":a.isEnabled()?"on":"off";
        }catch(SecurityException e){return "permission";}
        catch(RuntimeException e){return "unavailable";}
    }
    static void put(JSONObject o,String k,Object v){try{o.put(k,v);}catch(JSONException e){throw new IllegalStateException(e);}}
    private void update(String state,boolean done){Callback cb=callback;if(cb==null)return;JSONObject o=new JSONObject();put(o,"state",state);put(o,"done",done);cb.update(o);}
    private void fail(String state){Callback cb=callback;stop();if(cb!=null){JSONObject o=new JSONObject();put(o,"state",state);put(o,"done",true);cb.update(o);}}
    void prepare(Callback cb){
        if(generating){JSONObject o=new JSONObject();put(o,"state","Try again shortly");put(o,"done",true);cb.update(o);return;}
        stop();callback=cb;if(!legacyRemoved){fail("Unable to remove old Communicator storage");return;}final long request=generation;generating=true;
        update("Generating ephemeral key…",false);
        new Thread(()->{
            MeshRooms p=null;try{
                p=new MeshRooms();
            }catch(Exception e){if(p!=null)p.clear();p=null;}
            final MeshRooms result=p;
            main.post(()->{
                generating=false;
                if(generation!=request){if(result!=null)result.clear();return;}
                if(result==null){fail("Unable to generate session keys");return;}
                prepared=result;preparedAt=SystemClock.elapsedRealtime();
                try{
                    JSONObject o=new JSONObject();put(o,"sessionReady",true);put(o,"fingerprint",result.fingerprint());put(o,"username",result.username());state(o,result);put(o,"state","Ready to join public room");cb.update(o);
                    main.postDelayed(()->{if(generation==request)fail("Session expired. Create a new key.");},MeshProtocol.SESSION_TTL);
                }catch(Exception e){fail("Unable to generate public key");}
            });
        },"mnml-ephemeral-key").start();
    }
    boolean canExchange(){return prepared!=null&&SystemClock.elapsedRealtime()-preparedAt<MeshProtocol.SESSION_TTL;}
    void background(){stop();}
    void suspendForPicker(){clearTap();Session s=active;active=null;if(s!=null)s.close();}
    void resumeAfterPicker(){if(canExchange()&&active==null)start();}
    boolean pickerAllowed(){return active!=null&&active.ready&&canExchange();}
    boolean foreground(){return prepared!=null;}
    String shareText(String type,String recipient){
        try{return canExchange()&&"contact".equals(type)?prepared.publicKey():"";}catch(Exception e){return "";}
    }
    void clearTap(){tappedKey=tappedFingerprint="";tappedAt=0;}
    void receivedTap(String key){
        clearTap();if(!canExchange())return;
        try{
            tappedFingerprint=prepared.preview(key);tappedKey=key;tappedAt=SystemClock.elapsedRealtime();
            final long stamp=tappedAt;
            main.postDelayed(()->{if(tappedAt==stamp&&!tappedKey.isEmpty()){clearTap();if(callback!=null){JSONObject expired=new JSONObject();put(expired,"tapFingerprint","");put(expired,"state","NFC verification expired");callback.update(expired);}}},60000);
            JSONObject o=new JSONObject();put(o,"tapFingerprint",tappedFingerprint);put(o,"state","Compare the fingerprint before trusting.");callback.update(o);
        }catch(Exception e){update("Invalid public key",false);}
    }
    void trustTap(String fingerprint,String room){
        if(!canExchange()||tappedKey.isEmpty()||!tappedFingerprint.equals(fingerprint)||SystemClock.elapsedRealtime()-tappedAt>60000){clearTap();update("NFC verification expired",false);return;}
        try{
            prepared.trust(tappedKey,fingerprint);
            clearTap();
            if(room!=null&&!room.isEmpty()){
                prepared.addMember(room,fingerprint,SystemClock.elapsedRealtime(),System.currentTimeMillis());
                JSONObject o=new JSONObject();state(o,prepared);put(o,"state","Member invited");callback.update(o);
            }else{
                JSONObject o=new JSONObject();state(o,prepared);put(o,"openRoom","dm:"+fingerprint);put(o,"state","Touched contact trusted");callback.update(o);
            }
        }catch(Exception e){update("Unable to trust contact",false);}
    }
    private static void state(JSONObject o,MeshRooms protocol){
        put(o,"contacts",new JSONArray(protocol.contacts()));
        JSONArray groups=new JSONArray(),invites=new JSONArray();
        for(MeshRooms.Group g:protocol.groups()){
            JSONObject item=new JSONObject();put(item,"id",g.id);put(item,"label",g.label);put(item,"members",g.roster.size());put(item,"owner",g.owner.equals(protocol.fingerprint()));groups.put(item);
        }
        for(MeshRooms.Invitation i:protocol.invitations()){
            JSONObject item=new JSONObject();put(item,"id",i.group.id);put(item,"label",i.group.label);put(item,"from",i.from);put(item,"members",i.group.roster.size());invites.put(item);
        }
        put(o,"groups",groups);put(o,"invitations",invites);
    }
    void publishState(String label){
        if(prepared==null||callback==null)return;
        JSONObject o=new JSONObject();state(o,prepared);put(o,"state",label);callback.update(o);
    }
    void createGroup(String selection){
        if(active==null||!active.ready||selection==null||selection.length()>512)return;
        try{
            JSONArray json=new JSONArray(selection);if(json.length()>MeshRooms.MAX_CONTACTS)throw new IllegalArgumentException();
            ArrayList<String> fps=new ArrayList<>();for(int i=0;i<json.length();i++)fps.add(json.getString(i));
            MeshRooms.Group g=prepared.createGroup(fps,SystemClock.elapsedRealtime(),System.currentTimeMillis());
            JSONObject o=new JSONObject();state(o,prepared);put(o,"openRoom",g.id);put(o,"state","Group created; invitations queued");callback.update(o);
        }catch(Exception e){update("Unable to create room",false);}
    }
    void acceptInvitation(String id){
        if(active==null||!active.ready)return;
        try{
            prepared.expire(SystemClock.elapsedRealtime());prepared.acceptInvitation(id);
            JSONObject o=new JSONObject();state(o,prepared);put(o,"openRoom",id);put(o,"state","Group invitation accepted");callback.update(o);
            for(MeshRooms.Message m:prepared.recover(id,SystemClock.elapsedRealtime()))active.message(m,false);
        }catch(Exception e){update("Unable to accept invitation",false);}
    }
    void declineInvitation(String id){if(prepared!=null){prepared.decline(id);publishState("Invitation declined");}}
    void leaveGroup(String id){if(prepared!=null){prepared.leave(id);publishState("Group left");}}
    void removeContact(String fp){
        if(!canExchange())return;
        prepared.removeContact(fp);publishState("Contact removed");
    }
    void start(){
        if(active!=null)return;
        if(!canExchange()){fail("Session expired. Join again.");return;}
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
    void stop(){generation++;clearTap();Session s=active;active=null;if(s!=null)s.close();if(prepared!=null)prepared.clear();prepared=null;callback=null;}
    void deleteForMe(String id,String room){if(prepared!=null&&id!=null&&id.matches("[a-f0-9]{64}"))prepared.deleteForMe(id,room);}
    void send(String text,String recipient,String reply,String mime,String encoded){
        Session s=active;if(s==null||!s.ready||text==null||text.length()>320||reply==null||mime==null||encoded==null||encoded.length()>65536){update("Unable to send message",false);return;}
        byte[] media=null;try{
        if(!mime.isEmpty())media=android.util.Base64.decode(encoded,android.util.Base64.NO_WRAP);
        MeshRooms.Message m=s.protocol.send(recipient,new MeshRooms.Content(text.trim(),reply,mime,media),SystemClock.elapsedRealtime());
        if(m==null){s.status("Room message limit reached");return;}s.message(m,true);s.status("Message queued");
    }catch(Exception e){s.status("Unable to send message");}finally{if(media!=null)Arrays.fill(media,(byte)0);}}
    private final class Session {
        final BluetoothManager manager;final BluetoothAdapter adapter;final MeshRooms protocol;
        final BluetoothLeScanner scanner;final BluetoothLeAdvertiser advertiser;
        final LinkedHashMap<BluetoothDevice,Long> nearby=new LinkedHashMap<>(),retry=new LinkedHashMap<>();
        final HashMap<BluetoothDevice,Inbound> inbound=new HashMap<>();
        BluetoothGattServer server;BluetoothGatt client;BluetoothGattCharacteristic characteristic,authPipe,messagePipe;
        MeshProtocol.Encoder outgoing;MeshProtocol.Decoder incoming;
        final HashSet<String> remotePackets=new HashSet<>();
        byte[] challenge,clientNonce,authReceived;int phase;X25519PrivateKeyParameters clientEphemeral;MeshProtocol.Link link;
        boolean ready,closed,discovering;int payload=20;long lastExchange=-1,clientSince,clientProgress,started=SystemClock.elapsedRealtime();
        final class Inbound {
            final long since=SystemClock.elapsedRealtime();long progress=since;
            final X25519PrivateKeyParameters ephemeral=new X25519PrivateKeyParameters(MeshProtocol.RANDOM);
            final byte[] challenge=ephemeral.generatePublicKey().getEncoded();
            MeshProtocol.Link link;
            final MeshProtocol.Decoder authDecoder=new MeshProtocol.Decoder(1,MeshProtocol.NONCE+32),decoder=new MeshProtocol.Decoder(MeshProtocol.MAX_MESSAGES,MeshProtocol.MAX_WIRE);
            MeshProtocol.Encoder authEncoder=new MeshProtocol.Encoder(Collections.singletonList(challenge)),encoder;
            byte[] clientProof;int phase,mtu=20;
            boolean authorized(){return phase==3;}
        }
        Session(BluetoothManager m,BluetoothAdapter a,MeshRooms p){manager=m;adapter=a;protocol=p;scanner=a.getBluetoothLeScanner();advertiser=a.getBluetoothLeAdvertiser();}
        boolean live(){return active==this&&!closed;}
        void post(Runnable r){main.post(()->{
            if(!live())return;
            if(!allowed()){fail("Permission required");return;}
            try{r.run();}catch(SecurityException denied){fail("Permission required");}
            catch(RuntimeException e){fail("Bluetooth connection interrupted");}
        });}
        void status(String state){if(!live()||callback==null)return;JSONObject o=new JSONObject();put(o,"state",state);state(o,protocol);put(o,"ready",ready);put(o,"starting",!ready);callback.update(o);}
        void radioState(){
            if(!live()||callback==null)return;
            JSONObject o=new JSONObject();
            put(o,"nearby",nearby.size());
            put(o,"recentExchange",lastExchange>=0&&SystemClock.elapsedRealtime()-lastExchange<30000);
            callback.update(o);
        }
        void message(MeshRooms.Message m,boolean own){if(!live()||callback==null)return;JSONObject o=new JSONObject();put(o,"id",m.id);put(o,"room",m.room);put(o,"text",m.text);put(o,"reply",m.reply);put(o,"mime",m.mime);if(m.media!=null)put(o,"media",android.util.Base64.encodeToString(m.media,android.util.Base64.NO_WRAP));put(o,"author",m.author);put(o,"age",Math.max(0,SystemClock.elapsedRealtime()-m.received));put(o,"time",System.currentTimeMillis());put(o,"own",own||m.own);callback.update(o);}
        void receive(byte[] p){if(p!=null){int before=protocol.invitations().size();MeshRooms.Message m=protocol.accept(p,SystemClock.elapsedRealtime());if(m!=null)message(m,false);if(before!=protocol.invitations().size())publishState("New group invitation");}}
        void fail(String state){if(live())MeshRadio.this.fail(state);}
        void begin(){
            if(!allowed()){fail("Permission required");return;}
            try{
            server=manager.openGattServer(context,serverCallback);if(server==null){fail("Bluetooth LE unavailable");return;}
            BluetoothGattService svc=new BluetoothGattService(MeshRooms.SERVICE,BluetoothGattService.SERVICE_TYPE_PRIMARY);
            for(UUID uuid:new UUID[]{AUTH,PIPE})svc.addCharacteristic(new BluetoothGattCharacteristic(uuid,BluetoothGattCharacteristic.PROPERTY_READ|BluetoothGattCharacteristic.PROPERTY_WRITE,BluetoothGattCharacteristic.PERMISSION_READ|BluetoothGattCharacteristic.PERMISSION_WRITE));
            if(!server.addService(svc)){fail("Bluetooth LE unavailable");return;}
            status("Connecting…");main.postDelayed(tick,1000);
            }catch(SecurityException denied){fail("Permission required");}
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
                try{
                advertiser.startAdvertising(new AdvertiseSettings.Builder().setAdvertiseMode(AdvertiseSettings.ADVERTISE_MODE_LOW_POWER).setConnectable(true).setTxPowerLevel(AdvertiseSettings.ADVERTISE_TX_POWER_MEDIUM).build(),new AdvertiseData.Builder().setIncludeDeviceName(false).setIncludeTxPowerLevel(false).addServiceUuid(new ParcelUuid(MeshRooms.SERVICE)).build(),adCallback);
                scanner.startScan(Collections.singletonList(new ScanFilter.Builder().setServiceUuid(new ParcelUuid(MeshRooms.SERVICE)).build()),new ScanSettings.Builder().setScanMode(ScanSettings.SCAN_MODE_BALANCED).build(),scanCallback);
                }catch(SecurityException denied){fail("Permission required");}
            });}
            @Override public void onConnectionStateChange(BluetoothDevice d,int status,int state){post(()->{
                if(state==BluetoothProfile.STATE_CONNECTED&&status==BluetoothGatt.GATT_SUCCESS){
                    int pending=0;for(Inbound p:inbound.values())if(!p.authorized())pending++;
                    if(inbound.size()>=4||pending>=2){cancelPeer(d);return;}inbound.put(d,new Inbound());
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
                try{
                    if(frame==null){server.sendResponse(d,id,BluetoothGatt.GATT_FAILURE,offset,null);server.cancelConnection(d);}
                    else{p.progress=SystemClock.elapsedRealtime();server.sendResponse(d,id,BluetoothGatt.GATT_SUCCESS,0,frame);}
                }catch(SecurityException denied){fail("Permission required");}
            });}
            @Override public void onCharacteristicWriteRequest(BluetoothDevice d,int id,BluetoothGattCharacteristic c,boolean prepared,boolean response,int offset,byte[] value){
                byte[] f=value==null?null:value.clone();post(()->{
                    Inbound p=inbound.get(d);boolean ok=false;
                    if(p!=null&&!prepared&&response&&offset==0)try{
                        if(AUTH.equals(c.getUuid())&&p.phase==1){
                            byte[] proof=p.authDecoder.add(f);if(proof!=null)p.clientProof=proof;
                            if(p.authDecoder.ended){
                                if(p.clientProof==null||p.clientProof.length!=MeshProtocol.NONCE+32)throw new IllegalArgumentException("Proof");
                                byte[] nonce=Arrays.copyOf(p.clientProof,MeshProtocol.NONCE);
                                p.link=new MeshProtocol.Link(p.ephemeral,p.challenge,nonce,true);
                                if(!java.security.MessageDigest.isEqual(p.link.confirmation(false),Arrays.copyOfRange(p.clientProof,MeshProtocol.NONCE,p.clientProof.length)))throw new IllegalArgumentException("Proof");
                                int authorized=0;for(Inbound other:inbound.values())if(other.phase>=2)authorized++;
                                if(authorized>=2)throw new IllegalArgumentException("Busy");
                                p.authEncoder=new MeshProtocol.Encoder(Collections.singletonList(p.link.confirmation(true)));p.phase=2;
                            }
                            ok=true;
                        }else if(PIPE.equals(c.getUuid())&&p.authorized()){byte[] wire=p.decoder.add(f);if(wire!=null)receive(p.link.unwrap(wire));ok=true;}
                    }catch(Exception ignored){}
                    try{
                        if(response)server.sendResponse(d,id,ok?BluetoothGatt.GATT_SUCCESS:BluetoothGatt.GATT_FAILURE,0,null);
                        if(ok)p.progress=SystemClock.elapsedRealtime();else server.cancelConnection(d);
                        if(ok&&p.decoder.ended){
                            // The central must receive the final write acknowledgement.
                            // Let it close the link after acknowledging, with a bounded
                            // server-side cleanup in case it never disconnects.
                            lastExchange=SystemClock.elapsedRealtime();radioState();
                            main.postDelayed(()->{if(live()&&inbound.get(d)==p&&p.decoder.ended)cancelPeer(d);},1500);
                        }
                    }catch(SecurityException denied){fail("Permission required");}
                });
            }
        };
        final Runnable tick=new Runnable(){@Override public void run(){
            if(!live())return;
            if(!allowed()){fail("Permission required");return;}
            try{
                if(!adapter.isEnabled()){fail("Enable Bluetooth");return;}
                long now=SystemClock.elapsedRealtime();protocol.expire(now);
                if(!ready&&now-started>12000){fail("Bluetooth advertising unavailable");return;}
                nearby.values().removeIf(t->now-t>25000);retry.values().removeIf(t->now-t>90000);
                for(BluetoothDevice d:new ArrayList<>(inbound.keySet())){
                    Inbound p=inbound.get(d);if(now-p.since>(p.authorized()?120000:10000)||now-p.progress>8000){inbound.remove(d);if(p.link!=null)p.link.clear();server.cancelConnection(d);}
                }
                if(client!=null&&(now-clientSince>(phase>=3?120000:12000)||now-clientProgress>8000))disconnect();
                if(ready&&client==null){
                    BluetoothDevice best=null;long oldest=Long.MAX_VALUE;
                    for(BluetoothDevice d:nearby.keySet()){long last=retry.getOrDefault(d,-60000L);if(!inbound.containsKey(d)&&now-last>15000&&last<oldest){best=d;oldest=last;}}
                    if(best!=null){retry.put(best,now);while(retry.size()>32)retry.remove(retry.keySet().iterator().next());clientSince=clientProgress=now;payload=20;phase=0;discovering=false;client=best.connectGatt(context,false,clientCallback,BluetoothDevice.TRANSPORT_LE);}
                }
                if(ready){publishState("");radioState();}else status("Connecting…");main.postDelayed(this,1500+MeshProtocol.RANDOM.nextInt(1500));
            }catch(SecurityException denied){fail("Permission required");}
            catch(RuntimeException e){fail("Bluetooth connection interrupted");}
        }};
        void disconnect(){BluetoothGatt g=client;client=null;characteristic=authPipe=messagePipe=null;outgoing=null;incoming=null;remotePackets.clear();challenge=clientNonce=authReceived=null;clientEphemeral=null;if(link!=null)link.clear();link=null;phase=0;if(g!=null){try{g.disconnect();}catch(SecurityException revoked){}catch(RuntimeException ignored){}try{g.close();}catch(SecurityException revoked){}catch(RuntimeException ignored){}}}
        void cancelPeer(BluetoothDevice d){
            try{server.cancelConnection(d);}catch(SecurityException denied){fail("Permission required");}
        }
        void read(){
            if(!allowed()){fail("Permission required");return;}
            try{if(client==null||!client.readCharacteristic(characteristic))disconnect();}
            catch(SecurityException denied){fail("Permission required");}
        }
        void write(){
            if(client==null||outgoing==null)return;
            byte[] f=outgoing.next(payload);characteristic.setWriteType(BluetoothGattCharacteristic.WRITE_TYPE_DEFAULT);characteristic.setValue(f);
            try{if(!client.writeCharacteristic(characteristic))disconnect();else if(f[0]==0)outgoing=null;}
            catch(SecurityException denied){fail("Permission required");}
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
                        link=new MeshProtocol.Link(clientEphemeral,challenge,clientNonce,false);
                        byte[] signature=link.confirmation(false),proof=new byte[MeshProtocol.NONCE+signature.length];
                        System.arraycopy(clientNonce,0,proof,0,MeshProtocol.NONCE);System.arraycopy(signature,0,proof,MeshProtocol.NONCE,signature.length);
                        phase=1;outgoing=new MeshProtocol.Encoder(Collections.singletonList(proof));write();
                    }else{
                        if(!java.security.MessageDigest.isEqual(link.confirmation(true),authReceived)){disconnect();return;}
                        clientEphemeral=null;
                        phase=3;characteristic=messagePipe;incoming=new MeshProtocol.Decoder(MeshProtocol.MAX_MESSAGES,MeshProtocol.MAX_WIRE);read();
                    }
                }else if(phase==3){
                    if(packet!=null){packet=link.unwrap(packet);remotePackets.add(MeshProtocol.id(packet));receive(packet);}
                    if(incoming.ended){List<byte[]> packets=protocol.snapshot(SystemClock.elapsedRealtime());packets.removeIf(p->remotePackets.contains(MeshProtocol.id(p)));phase=4;outgoing=new MeshProtocol.Encoder(link.wrap(packets));write();}else read();
                }else disconnect();
            }catch(Exception e){disconnect();}
        });}
        void discover(BluetoothGatt g){
            if(g!=client||discovering)return;
            discovering=true;clientProgress=SystemClock.elapsedRealtime();
            try{if(!g.discoverServices())disconnect();}catch(SecurityException denied){fail("Permission required");}
        }
        final BluetoothGattCallback clientCallback=new BluetoothGattCallback(){
            @Override public void onConnectionStateChange(BluetoothGatt g,int status,int state){post(()->{
                if(g!=client)return;if(status!=BluetoothGatt.GATT_SUCCESS||state==BluetoothProfile.STATE_DISCONNECTED){disconnect();return;}
                try{if(state==BluetoothProfile.STATE_CONNECTED){clientProgress=SystemClock.elapsedRealtime();if(!g.requestMtu(247))discover(g);else main.postDelayed(()->{if(live()&&g==client)discover(g);},1800);}}
                catch(SecurityException denied){fail("Permission required");}
            });}
            @Override public void onMtuChanged(BluetoothGatt g,int mtu,int status){post(()->{if(g!=client)return;clientProgress=SystemClock.elapsedRealtime();if(status==BluetoothGatt.GATT_SUCCESS)payload=Math.max(20,Math.min(244,mtu-3));discover(g);});}
            @Override public void onServicesDiscovered(BluetoothGatt g,int status){post(()->{
                if(g!=client)return;BluetoothGattService svc=g.getService(MeshRooms.SERVICE);authPipe=svc==null?null:svc.getCharacteristic(AUTH);messagePipe=svc==null?null:svc.getCharacteristic(PIPE);
                if(status!=BluetoothGatt.GATT_SUCCESS||authPipe==null||messagePipe==null){disconnect();return;}clientProgress=SystemClock.elapsedRealtime();characteristic=authPipe;incoming=new MeshProtocol.Decoder(1,MeshProtocol.NONCE);read();
            });}
            @Override public void onCharacteristicRead(BluetoothGatt g,BluetoothGattCharacteristic c,int status){byte[] f=c.getValue();handleRead(g,f==null?null:f.clone(),status);}
            @Override public void onCharacteristicRead(BluetoothGatt g,BluetoothGattCharacteristic c,byte[] value,int status){handleRead(g,value==null?null:value.clone(),status);}
            @Override public void onCharacteristicWrite(BluetoothGatt g,BluetoothGattCharacteristic c,int status){post(()->{
                if(g!=client)return;if(status!=BluetoothGatt.GATT_SUCCESS){disconnect();return;}clientProgress=SystemClock.elapsedRealtime();
                if(outgoing!=null){write();return;}
                if(phase==1){phase=2;authReceived=null;incoming=new MeshProtocol.Decoder(1,32);read();}else{if(phase==4){lastExchange=SystemClock.elapsedRealtime();radioState();}disconnect();}
            });}
        };
        void close(){
            closed=true;ready=false;main.removeCallbacks(tick);disconnect();
            try{scanner.stopScan(scanCallback);}catch(SecurityException revoked){}catch(RuntimeException ignored){}try{advertiser.stopAdvertising(adCallback);}catch(SecurityException revoked){}catch(RuntimeException ignored){}
            if(server!=null){for(BluetoothDevice d:inbound.keySet())try{server.cancelConnection(d);}catch(SecurityException revoked){}catch(RuntimeException ignored){}try{server.close();}catch(SecurityException revoked){}catch(RuntimeException ignored){}server=null;}
            for(Inbound p:inbound.values())if(p.link!=null)p.link.clear();inbound.clear();nearby.clear();retry.clear();outgoing=null;incoming=null;
        }
    }
}
