package local.pea.preview;

import android.content.*;
import android.os.*;
import com.chaquo.python.PyObject;
import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.UUID;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

/** Native-only broker. External scripts never receive a JavaScript interface. */
final class RssWebsiteRenderer {
    static final int START=1,RESOURCE=2,RESPONSE=3,FINISH=4,CANCEL=5;
    private static final Semaphore SLOT=new Semaphore(1);
    static String render(Context context,String url,PyObject resource) {
        if(Looper.myLooper()==Looper.getMainLooper()||!SLOT.tryAcquire())return "";
        final Context app=context.getApplicationContext();
        final File dir=new File(app.getCacheDir(),"rss-render-"+UUID.randomUUID());
        final CountDownLatch done=new CountDownLatch(1);
        final AtomicBoolean closed=new AtomicBoolean();
        final ExecutorService pool=Executors.newFixedThreadPool(3);
        final Messenger[] remote={null};
        final boolean[] success={false};
        final Messenger client=new Messenger(new Handler(Looper.getMainLooper(),m->{
            if(closed.get())return true;
            if(m.what==RESOURCE&&m.arg1>0&&m.arg1<=96&&m.replyTo!=null){
                final int id=m.arg1;final String target=m.getData().getString("url","");
                final Messenger reply=m.replyTo;
                try{pool.execute(()->{
                    boolean ok=false;
                    File file=new File(dir,"resource-"+id);
                    try {
                        if(!closed.get()&&target.length()<=2048){
                            String payload=resource.call(target).toString();
                            if(!payload.isEmpty()&&payload.length()<=3*1024*1024&&!closed.get()){
                                Files.write(file.toPath(),payload.getBytes(StandardCharsets.UTF_8));ok=true;
                            }
                        }
                    }catch(Exception ignored){}
                    if(!closed.get())try{
                        Message response=Message.obtain(null,RESPONSE,id,ok?1:0);reply.send(response);
                    }catch(RemoteException ignored){}
                });}catch(RejectedExecutionException ignored){}
            }else if(m.what==FINISH){success[0]=m.arg1==1;done.countDown();}
            return true;
        }));
        ServiceConnection connection=new ServiceConnection(){
            @Override public void onServiceConnected(ComponentName name,IBinder binder){
                if(closed.get())return;
                remote[0]=new Messenger(binder);
                Message request=Message.obtain(null,START);request.replyTo=client;
                Bundle data=new Bundle();data.putString("url",url);data.putString("directory",dir.getAbsolutePath());request.setData(data);
                try{remote[0].send(request);}catch(RemoteException e){done.countDown();}
            }
            @Override public void onServiceDisconnected(ComponentName name){done.countDown();}
            @Override public void onBindingDied(ComponentName name){done.countDown();}
            @Override public void onNullBinding(ComponentName name){done.countDown();}
        };
        boolean bound=false;
        try{
            if(!dir.mkdir())return "";
            bound=app.bindService(new Intent(app,RssRenderService.class),connection,Context.BIND_AUTO_CREATE);
            if(!bound||!done.await(21,TimeUnit.SECONDS)||!success[0])return "";
            File file=new File(dir,"document");
            if(file.length()>2*1024*1024)return "";
            return new String(Files.readAllBytes(file.toPath()),StandardCharsets.UTF_8);
        }catch(Exception e){return "";}
        finally{
            closed.set(true);
            if(remote[0]!=null)try{remote[0].send(Message.obtain(null,CANCEL));}catch(RemoteException ignored){}
            if(bound)try{app.unbindService(connection);}catch(IllegalArgumentException ignored){}
            pool.shutdownNow();
            File[] files=dir.listFiles();if(files!=null)for(File file:files)file.delete();
            dir.delete();SLOT.release();
        }
    }
}
