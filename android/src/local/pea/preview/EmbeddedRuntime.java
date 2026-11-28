package local.pea.preview;

import android.content.Context;
import com.chaquo.python.Python;
import com.chaquo.python.PyObject;
import com.chaquo.python.android.AndroidPlatform;

/** Initialize the private database runtime without opening the UI or HTTP server. */
final class EmbeddedRuntime {
    static synchronized PyObject prepare(Context context) {
        Context app=context.getApplicationContext();
        AndroidSystem.initialize(app);
        if(!Python.isStarted())Python.start(new AndroidPlatform(app));
        PyObject module=Python.getInstance().getModule("pea_runtime");
        module.callAttr("prepare",app.getFilesDir().getAbsolutePath(),app.getApplicationInfo().nativeLibraryDir);
        return module;
    }
    static void reschedule(Context context) {
        prepare(context).callAttr("reschedule");
    }
}
