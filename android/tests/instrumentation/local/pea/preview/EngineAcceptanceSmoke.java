package local.pea.preview;

import android.app.Activity;
import android.app.Instrumentation;
import android.os.Bundle;
import com.chaquo.python.Python;
import com.chaquo.python.PyObject;
import java.io.*;

/** Small functional fixtures, not a throughput or memory benchmark. */
final class EngineAcceptanceSmoke {
    private static File copy(Instrumentation t,String name)throws IOException{
        File file=File.createTempFile("acceptance-engine-",".fixture",t.getTargetContext().getCacheDir());
        try(InputStream in=t.getContext().getAssets().open(name);OutputStream out=new FileOutputStream(file)){
            byte[] buf=new byte[65536];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);
        }catch(IOException failure){file.delete();throw failure;}
        return file;
    }
    static void run(Instrumentation t){
        Bundle out=new Bundle();File raw=null,speech=null;
        try{
            if(!EmbeddedUpgradeSmoke.isolated(t.getTargetContext()))throw new SecurityException("Isolated verification only");
            EmbeddedRuntime.prepare(t.getTargetContext());
            raw=copy(t,"fixture.dng");speech=copy(t,"speech.pcm");
            PyObject builtins=Python.getInstance().getModule("builtins"),g=builtins.callAttr("dict");
            g.callAttr("__setitem__","raw_path",raw.getPath());
            g.callAttr("__setitem__","speech_path",speech.getPath());
            builtins.callAttr("exec",
                "import io, json, pathlib, subprocess, tempfile, wave\n"+
                "from PIL import Image\nfrom shared import native\nfrom apps.media import backend as media\nfrom apps.planner import transcription\n"+
                "with open(raw_path,'rb') as f:\n    png,kind=media.decode_raw(f,pathlib.Path(raw_path).stat().st_size)\n"+
                "assert kind=='image/png'\nwith Image.open(io.BytesIO(png)) as image:\n    image.load(); assert image.size==(256,192)\n"+
                "with tempfile.TemporaryDirectory() as d:\n"+
                "    path=pathlib.Path(d)/'fixture.js'\n"+
                "    path.write_text('console.log(JSON.stringify({ok:6*7,os:typeof os,std:typeof std}));')\n"+
                "    result=json.loads(native.run(['qjs','--script',str(path)],timeout=10,stdout=subprocess.PIPE))\n"+
                "    assert result=={'ok':42,'os':'undefined','std':'undefined'}\n"+
                "    wave_path=pathlib.Path(d)/'fixture.wav'\n"+
                "    with wave.open(str(wave_path),'wb') as f:\n        f.setparams((1,2,16000,0,'NONE','not compressed')); f.writeframes(pathlib.Path(speech_path).read_bytes())\n"+
                "    with wave.open(str(wave_path),'rb') as f:\n"+
                "        model,vad=transcription.model_paths()\n"+
                "        text=transcription.transcribe_pcm(f,transcription.executable(),model,vad,lambda:None).lower()\n"+
                "    assert 'american' in text and 'country' in text\n",g);
            out.putString("native_raw_quickjs_whisper","PASS");
            t.finish(Activity.RESULT_OK,out);
        }catch(Throwable failure){out.putString("failure",failure.toString());t.finish(Activity.RESULT_CANCELED,out);}
        finally{if(raw!=null)raw.delete();if(speech!=null)speech.delete();}
    }
}
