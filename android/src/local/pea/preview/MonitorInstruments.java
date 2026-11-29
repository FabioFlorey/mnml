package local.pea.preview;

import android.Manifest;
import android.content.Context;
import android.content.pm.PackageManager;
import android.location.Location;
import android.location.LocationListener;
import android.location.LocationManager;
import android.location.GnssStatus;
import android.media.AudioRecord;
import android.media.AudioFormat;
import android.media.AudioManager;
import android.media.MediaRecorder;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import org.json.JSONObject;
import org.json.JSONArray;
import java.util.Arrays;

/** Explicit foreground-only GPS and PCM amplitude diagnostics. No recording or location history. */
final class MonitorInstruments {
    interface Callback {void update(JSONObject data);}
    private final Context context;
    private final Handler ui=new Handler(Looper.getMainLooper());
    private final LocationManager locations;
    private LocationListener listener;
    private GnssStatus.Callback gnss;
    private Location fix;
    private final java.util.Map<String,Location> pointFixes=new java.util.HashMap<>();
    private boolean pointMode,allowRecent;
    private long pointStarted;
    private static long age(Location l){return Math.max(0,(SystemClock.elapsedRealtimeNanos()-l.getElapsedRealtimeNanos())/1000000);}
    private Location bestPointFix(){
        Location best=null;double score=Double.POSITIVE_INFINITY;
        for(Location l:pointFixes.values()){
            long a=age(l);
            if(a>3000||!l.hasAccuracy()||!Float.isFinite(l.getAccuracy())||l.getAccuracy()<=0||
               (!allowRecent&&l.getElapsedRealtimeNanos()<pointStarted))continue;
            // Do not prefer a slightly more accurate but older moving position.
            double q=l.getAccuracy()+2*a/1000.0+(l.getAccuracy()>10?100:0);
            if(q<score){score=q;best=l;}
        }
        return best;
    }
    private int satellites=-1,used=-1,generation;
    private JSONArray sky;private long skyTime;
    private Callback callback;
    private SoundSession sound;
    private final java.util.concurrent.ExecutorService audioExecutor=java.util.concurrent.Executors.newSingleThreadExecutor(r->{Thread t=new Thread(r,"mnml-sound-meter");t.setDaemon(true);return t;});
    MonitorInstruments(Context c){context=c.getApplicationContext();locations=context.getSystemService(LocationManager.class);}
    static void put(JSONObject o,String key,Object value){try{o.put(key,value==null?JSONObject.NULL:value);}catch(org.json.JSONException ignored){}}
    static JSONObject status(String message){JSONObject o=new JSONObject();put(o,"state",message);return o;}
    boolean allowed(String kind){
        String p="gps".equals(kind)?Manifest.permission.ACCESS_FINE_LOCATION:Manifest.permission.RECORD_AUDIO;
        return context.checkSelfPermission(p)==PackageManager.PERMISSION_GRANTED;
    }
    void stop(){
        generation++;callback=null;ui.removeCallbacks(gpsTick);
        if(locations!=null){
            if(listener!=null)try{locations.removeUpdates(listener);}catch(RuntimeException ignored){}
            if(gnss!=null)try{locations.unregisterGnssStatusCallback(gnss);}catch(RuntimeException ignored){}
        }
        listener=null;gnss=null;fix=null;pointFixes.clear();pointMode=false;satellites=used=-1;sky=null;
        if(sound!=null){sound.cancel();sound=null;}
    }
    void destroy(){stop();audioExecutor.shutdownNow();}
    void start(String kind,Callback cb){
        stop();callback=cb;
        if(!allowed(kind)){cb.update(status("Permission required"));return;}
        if("gps".equals(kind))startGps();
        else if("sound".equals(kind)||"spectrum".equals(kind)||"voice".equals(kind)||"room".equals(kind)||"pitch".equals(kind)||"pcg".equals(kind)){sound=new SoundSession(generation,kind);audioExecutor.execute(sound);}
    }
    void startPoint(boolean guide,Callback cb){
        stop();callback=cb;
        if(!allowed("gps")){cb.update(status("Permission required"));return;}
        pointMode=true;allowRecent=guide;pointStarted=SystemClock.elapsedRealtimeNanos();
        startGps();
    }
    private void startGps(){
        if(locations==null){callback.update(status("GPS unavailable"));return;}
        final int token=generation;
        try{
            boolean gps=locations.getAllProviders().contains(LocationManager.GPS_PROVIDER)&&locations.isProviderEnabled(LocationManager.GPS_PROVIDER);
            boolean fused=pointMode&&android.os.Build.VERSION.SDK_INT>=31&&locations.getAllProviders().contains("fused")&&locations.isProviderEnabled("fused");
            if(!gps&&!fused){callback.update(status(locations.isLocationEnabled()?"GPS unavailable":"Enable device location"));return;}
            listener=new LocationListener(){
                @Override public void onLocationChanged(Location l){
                    if(token!=generation)return;
                    if(pointMode){
                        Location prior=pointFixes.get(l.getProvider());
                        if(prior==null||l.getElapsedRealtimeNanos()>prior.getElapsedRealtimeNanos())pointFixes.put(l.getProvider(),new Location(l));
                        ui.removeCallbacks(gpsTick);gpsTick.run();
                    }else fix=new Location(l);
                }
                @Override public void onProviderDisabled(String provider){if(token==generation){fix=null;pointFixes.remove(provider);if(LocationManager.GPS_PROVIDER.equals(provider))satellites=used=-1;}}
                @Override public void onProviderEnabled(String provider){}
                @Override public void onStatusChanged(String provider,int status,Bundle extras){}
            };
            if(gps)locations.requestLocationUpdates(LocationManager.GPS_PROVIDER,pointMode?500L:1000L,0f,listener,Looper.getMainLooper());
            if(fused){
                try{
                    android.location.LocationRequest request=new android.location.LocationRequest.Builder(500L)
                        .setQuality(android.location.LocationRequest.QUALITY_HIGH_ACCURACY)
                        .setMinUpdateIntervalMillis(250L).setMaxUpdateDelayMillis(0).build();
                    locations.requestLocationUpdates("fused",request,context.getMainExecutor(),listener);
                }catch(RuntimeException ex){if(!gps)throw ex;fused=false;}
            }
            if(pointMode&&allowRecent){
                for(String provider:new String[]{LocationManager.GPS_PROVIDER,"fused"}){
                    if(provider.equals(LocationManager.GPS_PROVIDER)?!gps:!fused)continue;
                    try{
                        Location recent=locations.getLastKnownLocation(provider);
                        if(recent!=null&&age(recent)<=2000&&recent.hasAccuracy()&&recent.getAccuracy()>0&&recent.getAccuracy()<=10)
                            pointFixes.put(provider,new Location(recent));
                    }catch(RuntimeException ignored){}
                }
            }
            gnss=new GnssStatus.Callback(){
                @Override public void onSatelliteStatusChanged(GnssStatus status){
                    if(token!=generation)return;
                    satellites=status.getSatelliteCount();used=0;
                    JSONArray points=new JSONArray();
                    for(int i=0;i<satellites;i++){
                        if(status.usedInFix(i))used++;
                        JSONObject p=new JSONObject();put(p,"azimuth",status.getAzimuthDegrees(i));put(p,"elevation",status.getElevationDegrees(i));put(p,"cn0",status.getCn0DbHz(i));put(p,"used",status.usedInFix(i));put(p,"svid",status.getSvid(i));put(p,"constellation",status.getConstellationType(i));points.put(p);
                    }
                    sky=points;skyTime=SystemClock.elapsedRealtime();
                }
            };
            try{locations.registerGnssStatusCallback(gnss,ui);}catch(RuntimeException ignored){}
            gpsTick.run();
        }catch(SecurityException ex){Callback c=callback;stop();c.update(status("Permission required"));}
        catch(RuntimeException ex){Callback c=callback;stop();c.update(status("GPS unavailable"));}
    }
    private final Runnable gpsTick=new Runnable(){
        @Override public void run(){
            Callback cb=callback;if(cb==null||listener==null)return;
            if(!allowed("gps")){stop();cb.update(status("Permission required"));return;}
            JSONObject o=status("Waiting for satellite fix");
            try{if(pointMode?!locations.isLocationEnabled():!locations.isProviderEnabled(LocationManager.GPS_PROVIDER)){fix=null;pointFixes.clear();put(o,"state","Enable device location");}}catch(RuntimeException ignored){}
            if(satellites>=0&&SystemClock.elapsedRealtime()-skyTime<10000){put(o,"skySampleMs",skyTime);put(o,"skyAgeMs",SystemClock.elapsedRealtime()-skyTime);put(o,"satellites",satellites);put(o,"used",used);put(o,"sky",sky);}
            Location l=pointMode?bestPointFix():fix;
            if(l!=null){
                long age=Math.max(0,(SystemClock.elapsedRealtimeNanos()-l.getElapsedRealtimeNanos())/1000000);
                put(o,"state",age>10000?"Stale fix":"Fix");put(o,"provider",l.getProvider());put(o,"ageMs",age);put(o,"sampleMs",l.getElapsedRealtimeNanos()/1e6);
                put(o,"captured",l.getTime());put(o,"latitude",l.getLatitude());put(o,"longitude",l.getLongitude());
                if(l.hasAccuracy())put(o,"accuracy",l.getAccuracy());
                if(l.hasAltitude())put(o,"altitude",l.getAltitude());
                if(l.hasVerticalAccuracy())put(o,"verticalAccuracy",l.getVerticalAccuracyMeters());
                if(l.hasSpeed())put(o,"speed",l.getSpeed());
                if(l.hasSpeedAccuracy())put(o,"speedAccuracy",l.getSpeedAccuracyMetersPerSecond());
                if(l.hasBearing())put(o,"bearing",l.getBearing());
                if(l.hasBearingAccuracy())put(o,"bearingAccuracy",l.getBearingAccuracyDegrees());
            }
            cb.update(o);if(callback==cb)ui.postDelayed(this,pointMode?500:1000);
        }
    };
    private static JSONArray array(double[] values){JSONArray a=new JSONArray();for(double v:values)a.put(Double.isFinite(v)?v:JSONObject.NULL);return a;}
    void finishAcoustic(){if(sound!=null&&sound.acoustic!=null)sound.finishRequested=true;}
    private final class SoundSession implements Runnable {
        final int token;final boolean spectrum;final String kind;final AcousticMeasurements.Session acoustic;
        volatile boolean finishRequested;
        volatile boolean cancelled;
        private AudioRecord record;
        SoundSession(int token,String kind){this.token=token;this.kind=kind;this.spectrum="spectrum".equals(kind);this.acoustic="voice".equals(kind)?new AcousticMeasurements.Voice():"pitch".equals(kind)?new AcousticMeasurements.Pitch():"room".equals(kind)?new AcousticMeasurements.Room():"pcg".equals(kind)?new HeartSound():null;}
        synchronized void cancel(){cancelled=true;if(record!=null)try{record.stop();}catch(RuntimeException ignored){}}
        void emit(JSONObject value){if(!cancelled)ui.post(()->{if(!cancelled&&generation==token&&sound==this&&callback!=null){if(value.has("sampleMs"))put(value,"ageMs",Math.max(0,SystemClock.elapsedRealtimeNanos()/1e6-value.optDouble("sampleMs")));callback.update(value);}});}
        @Override public void run(){
            AudioRecord r=null;short[] buffer=new short["pcg".equals(kind)?4800:1600],fft=spectrum?new short[InstrumentSpectrum.SIZE]:null;int fftAt=0,fftCount=0; // 100 ms at 16 kHz.
            try{
                if(cancelled)return;
                AudioManager audio=context.getSystemService(AudioManager.class);
                boolean raw=audio!=null&&"true".equalsIgnoreCase(audio.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED));
                int rate="pcg".equals(kind)?HeartSound.RATE:16000,source=raw?MediaRecorder.AudioSource.UNPROCESSED:MediaRecorder.AudioSource.MIC;
                int min=AudioRecord.getMinBufferSize(rate,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT);
                if(min<=0){emit(status("Microphone unavailable"));return;}
                r=new AudioRecord(source,rate,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT,Math.max(min,buffer.length*4));
                if(r.getState()!=AudioRecord.STATE_INITIALIZED){emit(status("Microphone unavailable"));return;}
                synchronized(this){if(cancelled)return;record=r;r.startRecording();}
                if(r.getRecordingState()!=AudioRecord.RECORDSTATE_RECORDING){emit(status("Microphone unavailable"));return;}
                long start=SystemClock.elapsedRealtime();double sum=0,peak=0;long count=0;boolean clipped=false;
                while(!cancelled){
                    int n=r.read(buffer,0,buffer.length,AudioRecord.READ_BLOCKING);
                    if(n<0){if(!cancelled)emit(status("Microphone interrupted"));break;}
                    if(n==0){Thread.sleep(20);continue;}
                    if(acoustic!=null){
                        AcousticMeasurements.Update update=acoustic.feed(buffer,n);
                        Arrays.fill(buffer,(short)0);
                        if(finishRequested&&(update==null||!update.done))update=acoustic.finish();
                        if(update!=null){
                            JSONObject o=status(update.state);
                            put(o,"done",update.done);put(o,"source",raw?"Unprocessed":"Microphone");put(o,"accepted",update.accepted);
                            if(Double.isFinite(update.progress))put(o,"progress",update.progress);
                            if(update.pcm!=null){
                                put(o,"pcm",android.util.Base64.encodeToString(update.pcm,android.util.Base64.NO_WRAP));
                                put(o,"sampleRate",update.sampleRate);Arrays.fill(update.pcm,(byte)0);
                            }
                            put(o,"duration",Double.isFinite(update.duration)?update.duration:null);put(o,"pitch",Double.isFinite(update.pitch)?update.pitch:null);
                            put(o,"low",Double.isFinite(update.low)?update.low:null);put(o,"high",Double.isFinite(update.high)?update.high:null);
                            if(update.times!=null){put(o,"times",array(update.times));put(o,"trace",array(update.trace));if(update.trace2!=null)put(o,"trace2",array(update.trace2));}
                            emit(o);if(update.done)break;
                        }
                        continue;
                    }
                    for(int i=0;i<n;i++){double v=buffer[i]/32768.0;sum+=v*v;peak=Math.max(peak,Math.abs(v));if(Math.abs((int)buffer[i])>=32760)clipped=true;}
                    if(fft!=null)for(int i=0;i<n;i++){fft[fftAt]=buffer[i];fftAt=(fftAt+1)%fft.length;fftCount=Math.min(fft.length,fftCount+1);}
                    count+=n;Arrays.fill(buffer,(short)0);
                    if(SystemClock.elapsedRealtime()-start>=250&&count>0){
                        JSONObject o=status(sum==0?"No signal or muted":"Reading");
                        put(o,"sampleMs",SystemClock.elapsedRealtimeNanos()/1e6);
                        put(o,"rmsDbfs",sum>0?Math.max(-120,10*Math.log10(sum/count)):null);
                        put(o,"peakDbfs",peak>0?Math.max(-120,20*Math.log10(peak)):null);
                        put(o,"clipped",clipped);put(o,"source",raw?"Unprocessed":"Microphone");
                        if(fft!=null&&fftCount==fft.length&&!clipped&&sum>0){
                            short[] ordered=new short[fft.length];for(int i=0;i<ordered.length;i++)ordered[i]=fft[(fftAt+i)%fft.length];
                            InstrumentSpectrum.Result spec=InstrumentSpectrum.analyze(ordered);Arrays.fill(ordered,(short)0);
                            JSONArray bands=new JSONArray();for(double b:spec.bands)bands.put(b);
                            put(o,"spectrum",bands);put(o,"peakHz",Double.isFinite(spec.peakHz)?spec.peakHz:null);put(o,"spectralPeakDb",spec.peakDb);
                        }
                        emit(o);sum=peak=0;count=0;clipped=false;start=SystemClock.elapsedRealtime();
                    }
                }
            }catch(SecurityException ex){emit(status("Permission required"));}
            catch(Exception ex){if(!cancelled)emit(status("Microphone unavailable"));}
            finally{
                Arrays.fill(buffer,(short)0);if(fft!=null)Arrays.fill(fft,(short)0);if(acoustic!=null)acoustic.clear();
                synchronized(this){if(r!=null){try{r.stop();}catch(RuntimeException ignored){}try{r.release();}catch(RuntimeException ignored){}}record=null;}
            }
        }
    }
}
