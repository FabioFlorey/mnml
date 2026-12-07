package local.pea.preview;

import android.app.Service;
import android.content.Intent;
import android.graphics.Bitmap;
import android.os.*;
import android.webkit.*;
import org.json.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicInteger;

/** Separate WebView process and profile. It does not start the embedded
 * runtime, share cookies, or admit any website to native APIs. */
public final class RssRenderService extends Service {
    private static final int LIMIT=2*1024*1024;
    private static final String POLICY="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' https: http:; style-src 'unsafe-inline' https: http:; img-src data: https: http:; connect-src https: http:; font-src https: http: data:; frame-src 'none'; child-src 'none'; worker-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
    private final Handler ui=new Handler(Looper.getMainLooper());
    private volatile Session session;
    private WebView web;
    private static boolean profileReady;
    private static final class Pending {
        final CountDownLatch latch=new CountDownLatch(1);
        volatile boolean ok;
    }
    private static final class Session {
        final String url;final File dir;final Messenger client;
        final AtomicInteger counter=new AtomicInteger();
        final ConcurrentHashMap<Integer,Pending> pending=new ConcurrentHashMap<>();
        final long end=SystemClock.elapsedRealtime()+18000;
        volatile boolean closed;
        String last="";int stable;long loaded;
        Session(String url,File dir,Messenger client){this.url=url;this.dir=dir;this.client=client;}
    }
    private final Messenger messages=new Messenger(new Handler(Looper.getMainLooper(),m->{
        if(m.what==RssWebsiteRenderer.START){
            if(session!=null){reply(m.replyTo,false);return true;}
            String path=m.getData().getString("directory","");
            String url=m.getData().getString("url","");
            File dir=new File(path);
            if(m.replyTo==null||!dir.getParentFile().equals(getCacheDir())||!dir.getName().matches("rss-render-[a-f0-9-]{36}")||!dir.isDirectory()){
                reply(m.replyTo,false);return true;
            }
            start(new Session(url,dir,m.replyTo));
        }else if(m.what==RssWebsiteRenderer.RESPONSE){
            Session s=session;Pending p=s==null?null:s.pending.get(m.arg1);
            if(p!=null){p.ok=m.arg2==1;p.latch.countDown();}
        }else if(m.what==RssWebsiteRenderer.CANCEL)finish(session,null,false);
        return true;
    }));
    @Override public IBinder onBind(Intent intent){return messages.getBinder();}
    @Override public void onCreate(){
        super.onCreate();
        if(!profileReady){
            WebView.setDataDirectorySuffix("rss-renderer");
            WebView.setWebContentsDebuggingEnabled(false);
            profileReady=true;
        }
    }
    private static WebResourceResponse denied(){
        return new WebResourceResponse("text/plain","UTF-8",403,"Blocked",Collections.emptyMap(),new ByteArrayInputStream(new byte[0]));
    }
    private WebResourceResponse resource(Session s,WebResourceRequest request){
        if(s.closed||session!=s||!"GET".equals(request.getMethod()))return denied();
        String u=request.getUrl().toString();
        if(!(u.startsWith("https://")||u.startsWith("http://"))||u.length()>2048)return denied();
        if(request.isForMainFrame()&&!u.equals(s.url))return denied();
        int id=s.counter.incrementAndGet();if(id>96)return denied();
        Pending p=new Pending();s.pending.put(id,p);
        File file=new File(s.dir,"resource-"+id);
        try{
            Message m=Message.obtain(null,RssWebsiteRenderer.RESOURCE,id,0);m.replyTo=messages;
            Bundle data=new Bundle();data.putString("url",u);m.setData(data);s.client.send(m);
            long remaining=s.end-SystemClock.elapsedRealtime();
            if(remaining<=0||!p.latch.await(Math.min(remaining,7000),TimeUnit.MILLISECONDS)||!p.ok||s.closed)return denied();
            if(file.length()>3*1024*1024)return denied();
            JSONObject result=new JSONObject(new String(Files.readAllBytes(file.toPath()),StandardCharsets.UTF_8));
            byte[] body=android.util.Base64.decode(result.getString("body"),android.util.Base64.DEFAULT);
            if(body.length>LIMIT)return denied();
            JSONObject h=result.getJSONObject("headers");
            String type=h.optString("Content-Type","application/octet-stream");
            String mime=type.split(";",2)[0].trim().toLowerCase(Locale.ROOT);
            String encoding="UTF-8";
            java.util.regex.Matcher charset=java.util.regex.Pattern.compile("(?i)charset\\s*=\\s*[\"']?([a-z0-9._-]+)").matcher(type);
            if(charset.find())encoding=charset.group(1);
            if(request.isForMainFrame()&&!mime.equals("text/html")&&!mime.equals("application/xhtml+xml"))return denied();
            Map<String,String> headers=new HashMap<>();
            headers.put("Content-Security-Policy",POLICY);headers.put("Cache-Control","no-store");
            headers.put("Referrer-Policy","no-referrer");headers.put("X-Content-Type-Options","nosniff");
            for(String key:new String[]{"Access-Control-Allow-Origin","Access-Control-Expose-Headers"})
                if(h.has(key))headers.put(key,h.getString(key));
            return new WebResourceResponse(mime,encoding,200,"OK",headers,new ByteArrayInputStream(body));
        }catch(Exception e){return denied();}
        finally{s.pending.remove(id);file.delete();}
    }
    private void start(Session s){
        session=s;
        try{
            if(!profileReady)throw new IllegalStateException();
            CookieManager cookies=CookieManager.getInstance();cookies.setAcceptCookie(false);
            cookies.removeAllCookies(null);
            WebStorage.getInstance().deleteAllData();
            ServiceWorkerController workers=ServiceWorkerController.getInstance();
            ServiceWorkerWebSettings ws=workers.getServiceWorkerWebSettings();
            ws.setBlockNetworkLoads(true);ws.setAllowContentAccess(false);ws.setAllowFileAccess(false);
            workers.setServiceWorkerClient(new ServiceWorkerClient(){@Override public WebResourceResponse shouldInterceptRequest(WebResourceRequest request){return denied();}});
            web=new WebView(this);
            web.clearCache(true);
            cookies.setAcceptThirdPartyCookies(web,false);
            WebSettings settings=web.getSettings();
            settings.setJavaScriptEnabled(true);settings.setBlockNetworkLoads(true);
            settings.setAllowFileAccess(false);settings.setAllowContentAccess(false);
            settings.setDomStorageEnabled(false);settings.setDatabaseEnabled(false);
            settings.setGeolocationEnabled(false);settings.setJavaScriptCanOpenWindowsAutomatically(false);
            settings.setSupportMultipleWindows(false);settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
            settings.setMediaPlaybackRequiresUserGesture(true);settings.setCacheMode(WebSettings.LOAD_NO_CACHE);
            web.setWebChromeClient(new WebChromeClient(){
                @Override public void onPermissionRequest(PermissionRequest request){request.deny();}
                @Override public void onGeolocationPermissionsShowPrompt(String origin,GeolocationPermissions.Callback callback){callback.invoke(origin,false,false);}
                @Override public boolean onCreateWindow(WebView view,boolean dialog,boolean gesture,Message result){return false;}
                @Override public boolean onJsAlert(WebView view,String url,String message,JsResult result){result.cancel();return true;}
                @Override public boolean onJsConfirm(WebView view,String url,String message,JsResult result){result.cancel();return true;}
                @Override public boolean onJsPrompt(WebView view,String url,String message,String value,JsPromptResult result){result.cancel();return true;}
                @Override public boolean onShowFileChooser(WebView view,ValueCallback<android.net.Uri[]> callback,FileChooserParams params){callback.onReceiveValue(null);return true;}
            });
            web.setWebViewClient(new WebViewClient(){
                @Override public WebResourceResponse shouldInterceptRequest(WebView view,WebResourceRequest request){return resource(s,request);}
                @Override public boolean shouldOverrideUrlLoading(WebView view,WebResourceRequest request){return true;}
                @Override public void onPageFinished(WebView view,String url){if(session==s&&s.url.equals(url)){s.loaded=SystemClock.elapsedRealtime();sample(s);}}
                @Override public void onReceivedError(WebView view,WebResourceRequest request,WebResourceError error){if(request.isForMainFrame())ui.post(()->finish(s,null,true));}
                @Override public boolean onRenderProcessGone(WebView view,RenderProcessGoneDetail detail){finish(s,null,true);return true;}
            });
            web.loadUrl(s.url);
            ui.postDelayed(()->finish(s,s.last.isEmpty()?null:s.last,true),18000);
        }catch(Throwable failure){finish(s,null,true);}
    }
    private void sample(Session s){
        if(session!=s||s.closed||web==null)return;
        // Wait for dynamic content, then sample the rendered DOM. Do not
        // trust page-supplied callbacks or allow it to choose a file path.
        web.evaluateJavascript("(function(){var e=document.documentElement;return e?e.outerHTML.slice(0,1500000):'';})()",json->{
            if(session!=s||s.closed)return;
            try{
                Object value=new JSONTokener(json).nextValue();
                String html=value instanceof String?(String)value:"";
                if(html.equals(s.last)&&!html.isEmpty())s.stable++;else{s.stable=0;s.last=html;}
                long elapsed=SystemClock.elapsedRealtime()-s.loaded;
                if((elapsed>=3000&&s.stable>=2&&s.pending.isEmpty())||elapsed>=12000){finish(s,html,true);return;}
            }catch(Exception ignored){}
            ui.postDelayed(()->sample(s),750);
        });
    }
    private static void reply(Messenger client,boolean ok){
        if(client!=null)try{client.send(Message.obtain(null,RssWebsiteRenderer.FINISH,ok?1:0,0));}catch(RemoteException ignored){}
    }
    private void finish(Session s,String html,boolean respond){
        if(s==null||session!=s)return;
        s.closed=true;session=null;
        for(Pending p:s.pending.values())p.latch.countDown();
        s.pending.clear();
        boolean ok=false;
        if(html!=null&&!html.isEmpty())try{
            byte[] data=html.getBytes(StandardCharsets.UTF_8);
            if(data.length<=LIMIT){Files.write(new File(s.dir,"document").toPath(),data);ok=true;}
        }catch(IOException ignored){}
        if(web!=null){web.stopLoading();web.destroy();web=null;}
        if(respond)reply(s.client,ok);
    }
    @Override public void onDestroy(){finish(session,null,false);super.onDestroy();}
}
