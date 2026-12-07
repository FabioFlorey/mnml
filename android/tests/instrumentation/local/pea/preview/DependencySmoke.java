package local.pea.preview;

import android.app.Activity;
import android.app.Instrumentation;
import android.os.Bundle;
import com.chaquo.python.Python;

/** Use an isolated package and synthetic in-memory images. */
final class DependencySmoke {
    static void run(Instrumentation test){
        Bundle result=new Bundle();
        if(!test.getTargetContext().getPackageName().endsWith(".verification")){
            result.putString("failure","Use the isolated embedded verification package");
            test.finish(Activity.RESULT_CANCELED,result);return;
        }
        try{
            EmbeddedRuntime.prepare(test.getTargetContext());
            Python.getInstance().getModule("builtins").callAttr("exec",
                "import io\nfrom PIL import Image, ImageFont, ImageDraw, features\n"+
                "assert features.version('freetype2') == '2.14.1'\n"+
                "image=Image.new('RGB',(128,64),'white')\n"+
                "font=ImageFont.load_default(size=20)\n"+
                "ImageDraw.Draw(image).text((2,2),'mnml',fill='black',font=font)\n"+
                "assert image.getextrema()[0][0]<255\n"+
                "buffer=io.BytesIO();image.save(buffer,format='JPEG');buffer.seek(0)\n"+
                "with Image.open(buffer) as decoded:\n    decoded.load(); assert decoded.size==(128,64)\n",Python.getInstance().getModule("builtins").callAttr("dict"));
            result.putString("pillow_freetype_2_14_1_and_jpeg","PASS");
            test.finish(Activity.RESULT_OK,result);
        }catch(Throwable failure){result.putString("failure",failure.toString());test.finish(Activity.RESULT_CANCELED,result);}
    }
}
