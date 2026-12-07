package local.pea.preview;

import android.content.Context;
import com.chaquo.python.Python;
import com.chaquo.python.PyObject;
import com.chaquo.python.android.AndroidPlatform;

/** Initialize the private database runtime without opening the UI or HTTP server. */
final class EmbeddedRuntime {
    static synchronized PyObject prepare(Context context) {
        Context app=context.getApplicationContext();
        if(BuildConfig.RUNTIME_PILOT&&!android.app.Application.getProcessName().endsWith(":runtime"))
            throw new IllegalStateException("Python must run in the runtime process");

        AndroidSystem.initialize(app);
        if(!Python.isStarted())Python.start(new AndroidPlatform(app));
        PyObject module=Python.getInstance().getModule("pea_runtime");
        module.callAttr("prepare",app.getFilesDir().getAbsolutePath(),app.getApplicationInfo().nativeLibraryDir,BuildConfig.RUNTIME_PILOT,BuildConfig.RUNTIME_PILOT);
        return module;
    }
    // Serialize cold metadata restoration with prepare(), including a
    // concurrent alarm receiver or RSS job. Once Python is active, use
    // its original locks and reconciliation rather than a second reader.
    static synchronized void restoreSchedules(Context context) {
        AndroidSystem.initialize(context);
        if(!Python.isStarted()&&NativeSchedule.restore(context))return;
        reschedule(context);
    }
    static void reschedule(Context context) {
        prepare(context).callAttr("reschedule");
    }
}
