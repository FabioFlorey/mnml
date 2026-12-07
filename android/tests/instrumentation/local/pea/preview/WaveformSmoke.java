package local.pea.preview;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.os.Bundle;
import com.chaquo.python.PyObject;
import com.chaquo.python.Python;
import java.io.*;
import java.nio.*;
import org.json.*;

/** Exercises packaged FFmpeg with synthetic stereo data, never user media. */
final class WaveformSmoke {
    static void run(Instrumentation test){
        Bundle result=new Bundle();
        File fixture=null;
        PyObject input=null;
        try{
            Context context=test.getTargetContext();
            EmbeddedRuntime.prepare(context);
            fixture=File.createTempFile("waveform-fixture-",".wav",context.getCacheDir());
            int samples=16000;
            ByteBuffer bytes=ByteBuffer.allocate(44+samples*4).order(ByteOrder.LITTLE_ENDIAN);
            bytes.put(new byte[]{'R','I','F','F'}).putInt(bytes.capacity()-8)
                .put(new byte[]{'W','A','V','E','f','m','t',' '}).putInt(16)
                .putShort((short)1).putShort((short)2).putInt(8000).putInt(32000)
                .putShort((short)4).putShort((short)16).put(new byte[]{'d','a','t','a'}).putInt(samples*4);
            for(int i=0;i<samples;i++){
                short v=(short)Math.round((i<8000?3000:24000)*Math.sin(i*Math.PI/8));
                bytes.putShort(v).putShort((short)-v);
            }
            try(FileOutputStream file=new FileOutputStream(fixture)){file.write(bytes.array());}
            Python python=Python.getInstance();
            input=python.getModule("builtins").callAttr("open",fixture.getPath(),"rb");
            PyObject wave=python.getModule("apps.media.backend").callAttr("waveform",input,fixture.length());
            JSONObject report=new JSONObject(python.getModule("json").callAttr("dumps",wave).toString());
            JSONArray bins=report.getJSONArray("bins");
            if(report.getInt("frames")!=samples||report.getInt("rate")!=8000||bins.length()!=960||
                Math.abs(bins.getDouble(0)+3000.0/32768)>.0001||
                Math.abs(bins.getDouble(959)-24000.0/32768)>.0001)throw new AssertionError("Native waveform mismatch");
            result.putString("native_ffmpeg_waveform","PASS");
            test.finish(Activity.RESULT_OK,result);
        }catch(Throwable failure){
            result.putString("failure",failure.toString());test.finish(Activity.RESULT_CANCELED,result);
        }finally{
            if(input!=null)try{input.callAttr("close");}catch(Throwable ignored){}
            if(fixture!=null)fixture.delete();
        }
    }
}
