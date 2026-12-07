package local.pea.preview;

import android.content.Context;
import android.media.*;
import android.os.*;
import java.util.Arrays;
import org.json.JSONObject;

/** Explicit foreground-only 20 kHz Morse. PCM is transient; no files. */
final class MorseAudio {
    final AudioManager audio;
    private final Context context;
    final Handler ui=new Handler(Looper.getMainLooper());
    HandlerThread thread;
    Handler worker;
    volatile Session active;
    MorseAudio(Context c){context=c.getApplicationContext();audio=c.getSystemService(AudioManager.class);}
    boolean available(boolean rx){
        try{return rx?AudioRecord.getMinBufferSize(MorseTone.RATE,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT)>0:
            speaker()!=null&&AudioTrack.getMinBufferSize(MorseTone.RATE,AudioFormat.CHANNEL_OUT_MONO,AudioFormat.ENCODING_PCM_16BIT)>0;}catch(Exception e){return false;}
    }
    AudioDeviceInfo speaker(){
        if(audio==null)return null;
        for(AudioDeviceInfo d:audio.getDevices(AudioManager.GET_DEVICES_OUTPUTS))if(d.getType()==AudioDeviceInfo.TYPE_BUILTIN_SPEAKER)return d;
        return null;
    }
    void start(String text,boolean rx,int hz,MorseLight.Callback cb){
        stop();ensureWorker();Session s=new Session(cb,rx,hz);active=s;
        worker.post(()->{try{if(rx)s.receive();else s.send(text);}catch(Exception e){s.emit(rx?"Microphone unavailable":"Audio unavailable",true,0,false,0);}finally{s.release();}});
    }
    void stop(){
        Session s=active;active=null;
        if(s!=null){s.cancelled=true;s.interrupt();}
    }
    private void ensureWorker(){
        if(worker!=null)return;
        thread=new HandlerThread("mnml-morse-audio");
        thread.start();worker=new Handler(thread.getLooper());
    }
    void destroy(){stop();if(thread!=null)thread.quitSafely();}
    final class Session{
        final MorseLight.Callback callback;
        final boolean rx;
        volatile boolean cancelled;
        volatile AudioTrack track;
        volatile AudioRecord record;
        final int hz;
        final MorseTone.Detector detector;
        Session(MorseLight.Callback cb,boolean rx,int hz){callback=cb;this.rx=rx;this.hz=hz;detector=new MorseTone.Detector(hz);}
        boolean live(){return active==this&&!cancelled;}
        void emit(String state,boolean done,double level,boolean signal,int progress){
            if(!live())return;
            JSONObject o=new JSONObject();try{o.put("state",state);o.put("done",done);o.put("level",level);o.put("signal",signal);o.put("progress",progress);if(rx)o.put("text",detector.decoder.value());}catch(Exception ignored){}
            ui.post(()->{if(live())callback.update(o);});
        }
        void send(String text)throws Exception{
            int[] pulses=MorseCode.encode(text);
            short[] pcm=new short[MorseTone.BLOCK];
            try{
                if(!live())return;
                AudioDeviceInfo sp=speaker();if(sp==null)throw new IllegalStateException();
                int rate=MorseTone.RATE,min=AudioTrack.getMinBufferSize(rate,AudioFormat.CHANNEL_OUT_MONO,AudioFormat.ENCODING_PCM_16BIT);
                if(min<=0)throw new IllegalStateException();
                AudioTrack t=new AudioTrack.Builder().setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MUSIC).build())
                    .setAudioFormat(new AudioFormat.Builder().setSampleRate(rate).setEncoding(AudioFormat.ENCODING_PCM_16BIT).setChannelMask(AudioFormat.CHANNEL_OUT_MONO).build())
                    .setTransferMode(AudioTrack.MODE_STREAM).setBufferSizeInBytes(Math.max(min,MorseTone.BLOCK*4)).build();
                track=t;
                if(t.getState()!=AudioTrack.STATE_INITIALIZED||t.getSampleRate()!=rate||!t.setPreferredDevice(sp))throw new IllegalStateException();
                if(!live())return;t.play();
                // Start with silent PCM to establish and verify the actual route.
                int written=t.write(pcm,0,pcm.length,AudioTrack.WRITE_BLOCKING);
                if(written!=pcm.length||!live())return;
                AudioDeviceInfo routed=t.getRoutedDevice();
                long routeDeadline=SystemClock.elapsedRealtime()+500;
                while(live()&&routed==null&&SystemClock.elapsedRealtime()<routeDeadline){SystemClock.sleep(20);routed=t.getRoutedDevice();}
                if(!live())return;
                if(routed==null||routed.getType()!=AudioDeviceInfo.TYPE_BUILTIN_SPEAKER)throw new IllegalStateException();
                int total=written;
                for(int i=0;i<pulses.length&&live();i++){
                    int p=pulses[i],duration=Math.abs(p)*MorseCode.UNIT*rate/1000;
                    emit("Sending",false,p>0?1:0,p>0,i*100/pulses.length);
                    for(int offset=0;offset<duration&&live();){
                        routed=t.getRoutedDevice();if(routed==null||routed.getType()!=AudioDeviceInfo.TYPE_BUILTIN_SPEAKER)throw new IllegalStateException();
                        int n=Math.min(pcm.length,duration-offset);MorseTone.fill(pcm,n,offset,duration,p>0,hz);
                        int count=t.write(pcm,0,n,AudioTrack.WRITE_BLOCKING);
                        if(count<=0){if(!live())return;throw new IllegalStateException();}
                        offset+=count;total+=count;
                    }
                }
                long deadline=SystemClock.elapsedRealtime()+2000;
                while(live()&&t.getPlaybackHeadPosition()<total&&SystemClock.elapsedRealtime()<deadline)SystemClock.sleep(15);
                if(live())emit(t.getPlaybackHeadPosition()>=total?"Sent":"Audio unavailable",true,0,false,100);
            }finally{Arrays.fill(pcm,(short)0);Arrays.fill(pulses,0);}
        }
        void receive()throws Exception{
            int rate=MorseTone.RATE,min=AudioRecord.getMinBufferSize(rate,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT);
            if(min<=0)throw new IllegalStateException();
            short[] pcm=new short[MorseTone.BLOCK];
            try{
                if(!live())return;
                if(context.checkSelfPermission(android.Manifest.permission.RECORD_AUDIO)!=android.content.pm.PackageManager.PERMISSION_GRANTED){
                    emit("Microphone permission required",true,0,false,0);return;
                }
                boolean raw=audio!=null&&"true".equalsIgnoreCase(audio.getProperty(AudioManager.PROPERTY_SUPPORT_AUDIO_SOURCE_UNPROCESSED));
                AudioRecord r=new AudioRecord(raw?MediaRecorder.AudioSource.UNPROCESSED:MediaRecorder.AudioSource.MIC,rate,AudioFormat.CHANNEL_IN_MONO,AudioFormat.ENCODING_PCM_16BIT,Math.max(min,MorseTone.BLOCK*4));
                record=r;
                if(r.getState()!=AudioRecord.STATE_INITIALIZED||r.getSampleRate()!=rate)throw new IllegalStateException();
                if(audio!=null)for(AudioDeviceInfo d:audio.getDevices(AudioManager.GET_DEVICES_INPUTS))if(d.getType()==AudioDeviceInfo.TYPE_BUILTIN_MIC){r.setPreferredDevice(d);break;}
                if(!live())return;r.startRecording();
                if(r.getRecordingState()!=AudioRecord.RECORDSTATE_RECORDING)throw new IllegalStateException();
                long first=SystemClock.elapsedRealtime(),frames=0;
                emit("Preparing microphone",false,0,false,0);
                while(live()&&SystemClock.elapsedRealtime()-first<180000){
                    int offset=0;
                    while(offset<pcm.length&&live()){
                        int n=r.read(pcm,offset,pcm.length-offset,AudioRecord.READ_BLOCKING);
                        if(n<=0){if(!live())return;throw new IllegalStateException();}
                        offset+=n;
                    }
                    if(!live())break;
                    frames+=pcm.length;
                    detector.sample(pcm,frames*1000/rate);
                    if(detector.blocks>=20&&detector.blocks%3==0)emit("Listening",false,detector.level,detector.signal,0);
                }
                if(live())emit("Stopped",true,0,false,100);
            }finally{Arrays.fill(pcm,(short)0);}
        }
        void interrupt(){
            AudioTrack t=track;if(t!=null)try{t.pause();t.flush();}catch(RuntimeException ignored){}
            AudioRecord r=record;if(r!=null)try{r.stop();}catch(RuntimeException ignored){}
        }
        void release(){
            interrupt();
            AudioTrack t=track;track=null;if(t!=null)try{t.release();}catch(RuntimeException ignored){}
            AudioRecord r=record;record=null;if(r!=null)try{r.release();}catch(RuntimeException ignored){}
        }
    }
}
