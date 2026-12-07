package local.pea.preview;

import android.content.Context;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.hardware.TriggerEvent;
import android.hardware.TriggerEventListener;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import org.json.JSONArray;
import org.json.JSONObject;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.Map;

/** Foreground-only, latest-value diagnostics. No files, network or retained samples. */
final class MonitorSensors implements SensorEventListener {
    interface Callback { void snapshot(String json); }
    private final SensorManager manager;
    private final Context context;
    private final MonitorStreams streams;
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final Map<Sensor,Entry> sensors=new LinkedHashMap<>();
    private Callback callback;
    private int nextId;
    private long lastRearm;
    private boolean dynamicRegistered,inventory;
    private Sensor selected;
    private boolean snapshotWaiting,snapshotFinished;
    private int selectionEpoch;
    private void resetSnapshot(){selectionEpoch++;snapshotWaiting=false;snapshotFinished=false;}
    private static boolean vendorSnapshot(Sensor s){return s!=null&&s.getStringType()!=null&&s.getStringType().startsWith("com.google.sensor.");}

    // Polled API telemetry is not a SensorManager event. Negative IDs cannot
    // collide with the per-session native sensor IDs. Only the selected row is read.
    private static final String[][] TELEMETRY={
        {"battery_charge_level","Battery Fuel Gauge"},
        {"battery_voltage","Battery Voltage"},
        {"battery_current","Battery Current"},
        {"battery_average_current","Battery Average Current"},
        {"battery_charge_counter","Battery Charge Counter"},
        {"battery_energy_counter","Battery Energy Counter"},
        {"battery_temperature","Battery Temperature"},
        {"wifi_rssi","Wi-Fi RSSI"},
        {"wifi_frequency","Wi-Fi Frequency"},
        {"wifi_tx_rate","Wi-Fi TX Link Rate"},
        {"wifi_rx_rate","Wi-Fi RX Link Rate"}
    };
    private int selectedTelemetry=-1;
    private boolean batteryPresent,wifiPresent;
    private long telemetryTime=-1,telemetrySamples,telemetryAttempt=-1;
    private Double telemetryValue;
    private String telemetryState="Open to measure";
    private void clearTelemetry(){
        selectedTelemetry=-1;telemetryTime=-1;telemetryAttempt=-1;telemetrySamples=0;telemetryValue=null;telemetryState="Open to measure";
    }
    private boolean telemetryAvailable(int i){return i<7?batteryPresent:wifiPresent;}
    private Double batteryProperty(int id,double divisor){
        android.os.BatteryManager bm=context.getSystemService(android.os.BatteryManager.class);
        if(bm==null)return null;
        long value=bm.getLongProperty(id);
        return value==Long.MIN_VALUE||value==Integer.MIN_VALUE?null:value/divisor;
    }
    @SuppressWarnings("deprecation") // WifiInfo connection metrics; no SSID or BSSID is read.
    private Double readTelemetry(int i){
        if(i<7){
            switch(i){
                case 0:return batteryProperty(android.os.BatteryManager.BATTERY_PROPERTY_CAPACITY,1);
                case 2:return batteryProperty(android.os.BatteryManager.BATTERY_PROPERTY_CURRENT_NOW,1000);
                case 3:return batteryProperty(android.os.BatteryManager.BATTERY_PROPERTY_CURRENT_AVERAGE,1000);
                case 4:return batteryProperty(android.os.BatteryManager.BATTERY_PROPERTY_CHARGE_COUNTER,1000);
                case 5:return batteryProperty(android.os.BatteryManager.BATTERY_PROPERTY_ENERGY_COUNTER,1000000000.0);
                default:
                    android.content.Intent b=context.registerReceiver(null,new android.content.IntentFilter(android.content.Intent.ACTION_BATTERY_CHANGED));
                    if(b==null)return null;
                    int raw=b.getIntExtra(i==1?android.os.BatteryManager.EXTRA_VOLTAGE:android.os.BatteryManager.EXTRA_TEMPERATURE,Integer.MIN_VALUE);
                    return raw==Integer.MIN_VALUE||(i==1&&raw<=0)?null:raw/(i==1?1000.0:10.0);
            }
        }
        android.net.wifi.WifiManager wm=context.getSystemService(android.net.wifi.WifiManager.class);
        android.net.wifi.WifiInfo info=wm==null?null:wm.getConnectionInfo();
        if(info==null||info.getSupplicantState()!=android.net.wifi.SupplicantState.COMPLETED)return null;
        int value=i==7?info.getRssi():i==8?info.getFrequency():i==9?info.getTxLinkSpeedMbps():info.getRxLinkSpeedMbps();
        return i==7?(value<=-127||value>0?null:(double)value):(value<=0?null:(double)value);
    }
    private void publishTelemetry(JSONArray list,long now){
        if(selectedTelemetry>=0&&(telemetryAttempt<0||now-telemetryAttempt>=1000000000L)){
            telemetryAttempt=now;
            try{
                telemetryValue=readTelemetry(selectedTelemetry);telemetryState=telemetryValue==null?"Unavailable":"Reading";
            }catch(SecurityException ex){telemetryValue=null;telemetryState="Permission required";}
            catch(RuntimeException ex){telemetryValue=null;telemetryState="Unavailable";}
            if(telemetryValue!=null){telemetryTime=now;telemetrySamples++;}
            else telemetryTime=-1;
        }
        for(int i=0;i<TELEMETRY.length;i++){
            if(!telemetryAvailable(i))continue;
            JSONObject row=new JSONObject();boolean active=i==selectedTelemetry;
            put(row,"id",-1-i);put(row,"name",TELEMETRY[i][1]);put(row,"type","mnml.sensor."+TELEMETRY[i][0]);
            put(row,"vendor","Android API");put(row,"mode",0);put(row,"primary",true);put(row,"polled",true);put(row,"pollIntervalMs",1000);
            put(row,"state",active?telemetryState:"Open to measure");put(row,"samples",active?telemetrySamples:0);
            JSONArray values=null;if(active&&telemetryValue!=null){values=new JSONArray();values.put((Object)telemetryValue);}
            put(row,"values",values);put(row,"sampleMs",active&&telemetryTime>=0?telemetryTime/1e6:null);put(row,"ageMs",active&&telemetryTime>=0?Math.max(0,(now-telemetryTime)/1000000):null);
            list.put(row);
        }
    }

    private long selectedAt;
    private int samplePeriod=100000,publishPeriod=250;
    private boolean vibration,magneticAC;
    private final MagneticAC ac=new MagneticAC();
    private final java.util.ArrayDeque<double[]> vibrationSamples=new java.util.ArrayDeque<>();
    private static final class Entry {
        final int id; final Sensor sensor;
        String state="Waiting"; JSONArray values; long time=-1;
        int accuracy=-2; boolean armed; long samples; boolean primary; long firstBits=-1;
        final SensorRateWindow rate=new SensorRateWindow();
        Entry(int id,Sensor sensor){this.id=id;this.sensor=sensor;}
    }
    MonitorSensors(Context context){this.context=context.getApplicationContext();streams=new MonitorStreams(context);manager=context.getSystemService(SensorManager.class);}
    private static void put(JSONObject obj,String key,Object value){
        try{obj.put(key,value==null?JSONObject.NULL:value);}catch(org.json.JSONException ignored){}
    }
    private void sample(Entry e,float[] values,long time,int accuracy){
        if(callback==null||e==null||(inventory&&(selected!=e.sensor||time<selectedAt||snapshotFinished)))return;
        JSONArray a=new JSONArray();
        for(float v:values){try{a.put(Float.isFinite(v)?(Object)(double)v:JSONObject.NULL);}catch(RuntimeException ignored){}}
        e.values=a;e.time=time;e.accuracy=accuracy;e.state="Reading";e.samples++;e.firstBits=values.length>0?Integer.toUnsignedLong(Float.floatToRawIntBits(values[0])):-1;
        if(inventory&&snapshotWaiting&&selected==e.sensor){
            snapshotWaiting=false;snapshotFinished=true;
            manager.unregisterListener(this,e.sensor);
            if(e.armed){manager.cancelTriggerSensor(triggers,e.sensor);e.armed=false;}
            republish();
        }

        if(inventory&&e.sensor.getReportingMode()==Sensor.REPORTING_MODE_CONTINUOUS)e.rate.add(time);
        if(magneticAC&&e.sensor.getType()==Sensor.TYPE_MAGNETIC_FIELD)ac.add(time,values,e.sensor.getMaximumRange());
        if(vibration&&e.sensor.getType()==Sensor.TYPE_LINEAR_ACCELERATION&&values.length>=3&&Float.isFinite(values[0])&&Float.isFinite(values[1])&&Float.isFinite(values[2])){
            double power=(double)values[0]*values[0]+(double)values[1]*values[1]+(double)values[2]*values[2];
            vibrationSamples.addLast(new double[]{time,power,values[0],values[1],values[2]});
            while(!vibrationSamples.isEmpty()&&(time-vibrationSamples.peekFirst()[0]>1000000000L||vibrationSamples.size()>512))vibrationSamples.removeFirst();
        }
    }
    private final TriggerEventListener triggers=new TriggerEventListener(){
        @Override public void onTrigger(TriggerEvent event){
            Entry e=sensors.get(event.sensor);if(e==null||callback==null)return;
            e.armed=false;sample(e,event.values,event.timestamp,-2);
        }
    };
    private final SensorManager.DynamicSensorCallback dynamic=new SensorManager.DynamicSensorCallback(){
        @Override public void onDynamicSensorConnected(Sensor sensor){if(callback!=null&&inventory){add(sensor);republish();}}
        @Override public void onDynamicSensorDisconnected(Sensor sensor){
            Entry e=sensors.remove(sensor);if(selected==sensor)selected=null;if(e!=null&&manager!=null){
                manager.unregisterListener(MonitorSensors.this,sensor);
                if(e.armed)manager.cancelTriggerSensor(triggers,sensor);
                republish();
            }
        }
    };
    private void arm(Entry e){
        try{
            e.armed=manager.requestTriggerSensor(triggers,e.sensor);
            if(!e.armed)e.state="Unavailable";
        }catch(SecurityException ex){e.state="Permission required";}
        catch(RuntimeException ex){e.state="Unavailable";}
    }
    private void add(Sensor sensor){
        if(sensors.containsKey(sensor))return;
        Entry e=new Entry(nextId++,sensor);sensors.put(sensor,e);
        try{e.primary=sensor.equals(manager.getDefaultSensor(sensor.getType()));}catch(RuntimeException ignored){}
        if(inventory){e.state="Open to measure";return;}
        activate(e);
    }
    private void activate(Entry e){
        Sensor sensor=e.sensor;e.state="Waiting";
        if((sensor.getType()==Sensor.TYPE_STEP_COUNTER||sensor.getType()==Sensor.TYPE_STEP_DETECTOR)&&context.checkSelfPermission(android.Manifest.permission.ACTIVITY_RECOGNITION)!=android.content.pm.PackageManager.PERMISSION_GRANTED){e.state="Permission required";return;}
        if(sensor.getReportingMode()==Sensor.REPORTING_MODE_ONE_SHOT){arm(e);return;}
        try{
            if(!manager.registerListener(this,sensor,samplePeriod,0,ui))e.state="Unavailable";
        }catch(SecurityException ex){e.state="Permission required";}
        catch(RuntimeException ex){e.state="Unavailable";}
    }
    // The catalog contains metadata only. Opening a row activates exactly that
    // sensor object, including non-default and dynamic instances.
    void select(int id,boolean enabled){select(id,enabled,false);}
    void measureOnce(int id){
        if(!inventory||callback==null)return;
        for(Entry e:sensors.values())if(e.id==id&&e.sensor==selected&&vendorSnapshot(e.sensor)){select(id,true,true);return;}
    }
    private void select(int id,boolean enabled,boolean oneShot){
        if(!inventory||callback==null)return;
        resetSnapshot();
        if(manager!=null)manager.unregisterListener(this);
        clearTelemetry();streams.stop();
        for(Entry e:sensors.values()){
            if(e.armed)try{manager.cancelTriggerSensor(triggers,e.sensor);}catch(RuntimeException ignored){}
            e.armed=false;e.values=null;e.time=-1;e.firstBits=-1;e.samples=0;e.rate.clear();e.accuracy=-2;e.state="Open to measure";
        }
        selected=null;
        if(enabled&&id<0&&id>=-TELEMETRY.length&&telemetryAvailable(-1-id))selectedTelemetry=-1-id;
        if(enabled&&id<=-100)streams.select(id);
        if(enabled)for(Entry e:sensors.values())if(e.id==id){
            selected=e.sensor;selectedAt=SystemClock.elapsedRealtimeNanos();snapshotWaiting=oneShot&&vendorSnapshot(e.sensor);
            activate(e);
            if(snapshotWaiting){
                int epoch=selectionEpoch;
                if(!"Waiting".equals(e.state)){snapshotWaiting=false;snapshotFinished=true;}
                else ui.postDelayed(()->{
                    if(epoch!=selectionEpoch||!snapshotWaiting||selected!=e.sensor)return;
                    snapshotWaiting=false;snapshotFinished=true;
                    manager.unregisterListener(this,e.sensor);
                    if(e.armed){manager.cancelTriggerSensor(triggers,e.sensor);e.armed=false;}
                    e.state="No measurement received";republish();
                },5000);
            }
            break;
        }
        republish();
    }
    String streamPermission(int id){return inventory?streams.permission(id):null;}
    void testOutput(int id){if(inventory&&callback!=null)streams.testOutput(id);}
    void destroy(){stop();streams.destroy();}
    void touch(android.view.MotionEvent e){if(inventory)streams.touch(e);}
    void key(android.view.KeyEvent e){if(inventory)streams.key(e);}
    int firstAvailable(int... types){if(manager!=null)for(int type:types)if(manager.getDefaultSensor(type)!=null)return type;return -1;}
    void start(Callback cb){start(cb,null);}
    void start(Callback cb,int[] types){start(cb,types,false);}
    void start(Callback cb,int[] types,boolean vibrationMode){start(cb,types,vibrationMode,false);}
    void start(Callback cb,int[] types,boolean vibrationMode,boolean acMode){
        stop();vibration=vibrationMode;magneticAC=acMode;callback=cb;nextId=0;lastRearm=0;inventory=types==null;samplePeriod=inventory?50000:magneticAC?5000:vibration?10000:20000;publishPeriod=inventory||magneticAC?250:100;
        if(inventory){
            streams.inventory();
            try{
                android.content.Intent b=context.registerReceiver(null,new android.content.IntentFilter(android.content.Intent.ACTION_BATTERY_CHANGED));
                batteryPresent=b!=null&&b.getBooleanExtra(android.os.BatteryManager.EXTRA_PRESENT,true);
            }catch(RuntimeException ex){batteryPresent=false;}
            wifiPresent=context.getPackageManager().hasSystemFeature(android.content.pm.PackageManager.FEATURE_WIFI);
        }
        if(manager!=null){
            try{
                if(types==null){
                    for(Sensor s:manager.getSensorList(Sensor.TYPE_ALL))add(s);
                    for(Sensor s:manager.getDynamicSensorList(Sensor.TYPE_ALL))add(s);
                    manager.registerDynamicSensorCallback(dynamic,ui);dynamicRegistered=true;
                }else for(int type:types){if(type<0)continue;Sensor s=manager.getDefaultSensor(type);if(s!=null)add(s);}
            }catch(RuntimeException ignored){}
        }
        publish.run();
    }
    void stop(){
        callback=null;ui.removeCallbacks(publish);
        if(manager!=null){
            try{manager.unregisterListener(this);}catch(RuntimeException ignored){}
            for(Entry e:new ArrayList<>(sensors.values()))if(e.armed)try{manager.cancelTriggerSensor(triggers,e.sensor);}catch(RuntimeException ignored){}
            if(dynamicRegistered)try{manager.unregisterDynamicSensorCallback(dynamic);}catch(RuntimeException ignored){}
        }
        dynamicRegistered=false;inventory=false;selected=null;resetSnapshot();clearTelemetry();streams.stop();batteryPresent=false;wifiPresent=false;sensors.clear();vibration=false;vibrationSamples.clear();magneticAC=false;ac.clear();
    }
    private void republish(){ui.removeCallbacks(publish);if(callback!=null)ui.post(publish);}
    private final Runnable publish=new Runnable(){
        @Override public void run(){
            Callback cb=callback;if(cb==null)return;
            long now=SystemClock.elapsedRealtimeNanos();JSONArray list=new JSONArray();
            boolean rearm=now-lastRearm>=1000000000L;if(rearm)lastRearm=now;
            for(Entry e:sensors.values()){
                Sensor s=e.sensor;JSONObject row=new JSONObject();
                put(row,"id",e.id);put(row,"name",s.getName());put(row,"vendor",s.getVendor());put(row,"type",s.getStringType());put(row,"typeId",s.getType());
                put(row,"mode",s.getReportingMode());put(row,"range",s.getMaximumRange());put(row,"resolution",s.getResolution());put(row,"power",s.getPower());put(row,"wakeUp",s.isWakeUpSensor());
                put(row,"primary",e.primary);put(row,"samples",e.samples);put(row,"minDelayUs",s.getMinDelay());put(row,"maxDelayUs",s.getMaxDelay());
                if(vibration&&s.getType()==Sensor.TYPE_LINEAR_ACCELERATION){
                    while(!vibrationSamples.isEmpty()&&now-vibrationSamples.peekFirst()[0]>1000000000L)vibrationSamples.removeFirst();
                    if(vibrationSamples.size()>=2){
                        double sum=0,peak=0;for(double[] point:vibrationSamples){sum+=point[1];peak=Math.max(peak,point[1]);}
                        put(row,"rms",Math.sqrt(sum/vibrationSamples.size()));put(row,"peak",Math.sqrt(peak));
                        JSONArray window=new JSONArray();
                        int stride=Math.max(1,(vibrationSamples.size()+126)/127),index=0;
                        for(double[] point:vibrationSamples){
                            if(index%stride==0||index==vibrationSamples.size()-1){
                                JSONArray xyz=new JSONArray();
                                xyz.put((Object)point[2]);xyz.put((Object)point[3]);xyz.put((Object)point[4]);window.put(xyz);
                            }
                            index++;
                        }
                        put(row,"vibrationWindow",window);
                        double span=(vibrationSamples.peekLast()[0]-vibrationSamples.peekFirst()[0])/1e9;
                        if(span>0)put(row,"sampleHz",(vibrationSamples.size()-1)/span);
                    }
                }
                if(magneticAC&&s.getType()==Sensor.TYPE_MAGNETIC_FIELD){
                    MagneticAC.Result r=ac.read(now);
                    put(row,"acState",s.getReportingMode()!=Sensor.REPORTING_MODE_CONTINUOUS?"Insufficient magnetic sampling rate":r.state);
                    if(Double.isFinite(r.rate))put(row,"sampleHz",r.rate);
                    if(s.getReportingMode()==Sensor.REPORTING_MODE_CONTINUOUS){
                        if(Double.isFinite(r.at50))put(row,"ac50",r.at50);
                        if(Double.isFinite(r.at60))put(row,"ac60",r.at60);
                    }
                }
                if(inventory&&s==selected&&s.getReportingMode()==Sensor.REPORTING_MODE_CONTINUOUS)put(row,"observedHz",e.rate.hertz(now));
                if(inventory&&vendorSnapshot(s)){
                    put(row,"snapshotCapable",true);
                    put(row,"snapshotWaiting",s==selected&&snapshotWaiting);
                    put(row,"snapshotFinished",s==selected&&snapshotFinished);
                    if("com.google.sensor.camera_vsync".equals(s.getStringType())&&e.firstBits>=0)put(row,"firstFloatBits",e.firstBits);
                }
                put(row,"values",e.values);put(row,"sampleMs",e.time<0?null:e.time/1e6);put(row,"ageMs",e.time<0?null:Math.max(0,(now-e.time)/1000000));put(row,"accuracy",e.accuracy);put(row,"state",e.state);list.put(row);
                // Trigger sensors deliver one event and disarm. Re-arm at most
                // once per second; preserve the last event and timestamp.
                if(rearm&&(!inventory||s==selected&&!snapshotFinished&&!snapshotWaiting)&&s.getReportingMode()==Sensor.REPORTING_MODE_ONE_SHOT&&!e.armed&&"Reading".equals(e.state))arm(e);
            }
            if(inventory){publishTelemetry(list,now);streams.append(list,now);}
            cb.snapshot(list.toString());
            if(callback==cb&&(!inventory||selected!=null&&!snapshotFinished||selectedTelemetry>=0||streams.running()))ui.postDelayed(this,publishPeriod);
        }
    };
    @Override public void onSensorChanged(SensorEvent event){sample(sensors.get(event.sensor),event.values,event.timestamp,event.accuracy);}
    @Override public void onAccuracyChanged(Sensor sensor,int accuracy){Entry e=sensors.get(sensor);if(e!=null&&(!inventory||selected==sensor))e.accuracy=accuracy;}
}
