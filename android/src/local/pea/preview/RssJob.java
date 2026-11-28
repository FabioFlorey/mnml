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
    }
    private Run run;
    @Override public boolean onStartJob(JobParameters params) {
        Run task=new Run();run=task;
        new Thread(()->{
            boolean retry=false;
            try{EmbeddedRuntime.prepare(this).callAttr("refresh_background",task);}
            catch(Throwable e){android.util.Log.w("PEA","RSS job failed",e);retry=true;}
            final boolean again=retry;
            new Handler(Looper.getMainLooper()).post(()->{if(run==task&&!task.cancelled){run=null;jobFinished(params,again);}});
        },"pea-rss-job").start();
        return true;
    }
    @Override public boolean onStopJob(JobParameters params){
        if(run!=null){run.cancelled=true;run=null;}
        return true;
    }
}
