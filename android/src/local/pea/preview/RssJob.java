package local.pea.preview;

import android.app.job.JobService;
import android.app.job.JobParameters;
import android.os.Handler;
import android.os.Looper;

/** Android owns the job lifetime; no foreground service or permanent worker. */
public final class RssJob extends JobService {
    public static final class Run {
        private volatile boolean cancelled;
        public boolean isCancelled(){return cancelled;}
        void cancel(){cancelled=true;}
    }
    private Run run;
    // Package-private synthetic instrumentation counters; no user data.
    static volatile int completedForTest,startedForTest;
    static volatile boolean retryForTest;
    @Override public boolean onStartJob(JobParameters params) {
        // A stopped worker may still be unwinding; Python reports a retry
        // rather than falsely reporting a replacement job as completed.
        if(run!=null)run.cancel();
        Run task=new Run();run=task;
        if(BuildConfig.RUNTIME_PILOT||BuildConfig.VERIFICATION)startedForTest++;
        new Thread(()->{
            boolean retry=false;
            try{
                if(BuildConfig.RUNTIME_PILOT){
                    try(RuntimeClient client=new RuntimeClient(this)){retry=task.isCancelled()||client.refresh(task);}
                }else retry=EmbeddedRuntime.prepare(this).callAttr("refresh_background",task).toBoolean();
            }
            catch(Throwable e){AppDiagnostics.warn("RSS job failed",e);retry=true;}
            final boolean again=retry;
            new Handler(Looper.getMainLooper()).post(()->{if(run==task&&!task.cancelled){run=null;if(BuildConfig.RUNTIME_PILOT||BuildConfig.VERIFICATION){retryForTest=again;completedForTest++;}jobFinished(params,again);}});
        },"pea-rss-job").start();
        return true;
    }
    @Override public void onDestroy(){
        if(run!=null){run.cancel();run=null;}
        super.onDestroy();
    }
    @Override public boolean onStopJob(JobParameters params){
        if(run!=null){run.cancel();run=null;}
        return true;
    }
}
