package local.pea.preview;

import android.app.Instrumentation;
import android.content.Context;
import android.os.SystemClock;
import android.webkit.CookieManager;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicReference;

/** Headless synthetic origin-storage fixture shared by legacy and current APKs. */
final class UpgradeWebStorage {
    private static final String ORIGIN="http://127.0.0.1:18765";
    private static final String KEY="mnml-upgrade-fixture";
    private static String js(Instrumentation t,WebView web,String expression)throws Exception{
        CountDownLatch done=new CountDownLatch(1);
        AtomicReference<String> result=new AtomicReference<>();
        t.runOnMainSync(()->web.evaluateJavascript(expression,value->{result.set(value);done.countDown();}));
        if(!done.await(5,TimeUnit.SECONDS))throw new AssertionError("Upgrade WebView JS timeout");
        return result.get();
    }
    static void run(Instrumentation t,String token,boolean seed)throws Exception{
        run(t,token,seed,false);
    }
    static void run(Instrumentation t,String token,boolean seed,boolean candidate)throws Exception{
        String key=candidate?KEY+"-candidate":KEY;
        String marker=candidate?"candidate-v0108":"legacy-v0100";
        String draftKey=candidate?"candidate-upgrade-draft":"legacy-upgrade-draft";
        String title=candidate?"Candidate offline draft":"Legacy offline draft";
        String id=candidate?"00000000-0000-0000-0000-000000000010":"00000000-0000-0000-0000-000000000009";
        Context app=t.getTargetContext();
        if(!app.getPackageName().endsWith(".runtimepilot")&&!app.getPackageName().endsWith(".verification"))throw new SecurityException("Isolated fixture only");
        AtomicReference<WebView> ref=new AtomicReference<>();
        CountDownLatch loaded=new CountDownLatch(1);
        try{
            t.runOnMainSync(()->{
                WebView web=new WebView(app);ref.set(web);
                web.getSettings().setJavaScriptEnabled(true);web.getSettings().setDomStorageEnabled(true);
                web.setWebViewClient(new WebViewClient(){
                    @Override public void onPageFinished(WebView view,String url){if((ORIGIN+"/settings/").equals(url))loaded.countDown();}
                });
                CookieManager.getInstance().setCookie(ORIGIN,"pea_session="+token+"; Path=/; HttpOnly; SameSite=Strict",ok->{
                    if(ok)web.loadUrl(ORIGIN+"/settings/");else loaded.countDown();
                });
            });
            if(!loaded.await(20,TimeUnit.SECONDS))throw new AssertionError("Upgrade WebView load timeout");
            WebView web=ref.get();
            if(!"true".equals(js(t,web,"location.origin==='"+ORIGIN+"'&&!!document.querySelector('main')")))
                throw new AssertionError("Incorrect upgrade origin");
            String draft="{key:'"+draftKey+"',savedAt:1700000000000,payload:{id:'"+id+"',revision:0,title:'"+title+"',blocks:[{type:'text',runs:[{text:'Preserve across install-replace',marks:[]}]}],folder:'',tags:[],assets:[]},pinned:0}";
            String setup="window.__upgradeDone=false;window.__upgradeOK=false;window.__upgradeLocal=false;window.__upgradeDraft=false;window.__upgradeError='';";
            String open="const req=indexedDB.open('local-notes-recovery',1);req.onupgradeneeded=()=>{for(const n of ['drafts','cache'])if(!req.result.objectStoreNames.contains(n))req.result.createObjectStore(n,{keyPath:'key'})};";
            if(seed)js(t,web,"(()=>{"+setup+"localStorage.setItem('"+key+"','"+marker+"');window.__upgradeLocal=localStorage.getItem('"+key+"')==='"+marker+"';"+open+
                "req.onsuccess=()=>{const db=req.result,tx=db.transaction('drafts','readwrite',{durability:'strict'});tx.objectStore('drafts').put({key:'"+draftKey+"',value:"+draft+"});tx.oncomplete=()=>{db.close();window.__upgradeDraft=true;window.__upgradeOK=window.__upgradeLocal;window.__upgradeDone=true};tx.onabort=()=>{window.__upgradeError='transaction';window.__upgradeDone=true}};req.onerror=()=>{window.__upgradeError='open';window.__upgradeDone=true};return true})()");
            else js(t,web,"(()=>{"+setup+"window.__upgradeLocal=localStorage.getItem('"+key+"')==='"+marker+"';"+open+"req.onsuccess=()=>{const db=req.result,tx=db.transaction('drafts','readonly'),get=tx.objectStore('drafts').get('"+draftKey+"');tx.oncomplete=()=>{const d=get.result?.value;window.__upgradeDraft=d?.payload?.title==='"+title+"'&&d.payload.blocks[0].runs[0].text==='Preserve across install-replace';window.__upgradeOK=window.__upgradeLocal&&window.__upgradeDraft;window.__upgradeDone=true;db.close()};tx.onabort=()=>{window.__upgradeError='transaction';window.__upgradeDone=true}};req.onerror=()=>{window.__upgradeError='open';window.__upgradeDone=true};return true})()");
            long end=SystemClock.elapsedRealtime()+12000;
            while(SystemClock.elapsedRealtime()<end&&!"true".equals(js(t,web,"window.__upgradeDone")))SystemClock.sleep(100);
            if(!"true".equals(js(t,web,"window.__upgradeDone&&window.__upgradeOK")))
                throw new AssertionError("Origin storage not preserved: "+js(t,web,"JSON.stringify({done:window.__upgradeDone,local:window.__upgradeLocal,draft:window.__upgradeDraft,error:window.__upgradeError})"));
            // Chromium localStorage commits asynchronously. Give it a real
            // disk-flush interval before instrumentation tears down the process.
            if(seed)SystemClock.sleep(6500);
        }finally{
            t.runOnMainSync(()->{WebView web=ref.get();if(web!=null){web.stopLoading();web.destroy();}CookieManager.getInstance().flush();});
        }
    }
}
