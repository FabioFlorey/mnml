package local.pea.preview;

import android.app.Activity;
import android.os.Bundle;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.Insets;
import android.view.Gravity;
import android.view.View;
import android.view.WindowInsets;
import android.webkit.*;
import android.widget.*;
import java.util.Collections;
import java.io.IOException;

/** Isolated measurement-only shell. Never included in the production APK. */
public final class ProfileShellActivity extends Activity {
    private WebView web;
    private boolean bound;
    private TextView workerStatus;
    private android.content.ServiceConnection connection;
    private final android.os.Messenger replies=new android.os.Messenger(new android.os.Handler(android.os.Looper.getMainLooper()){
        @Override public void handleMessage(android.os.Message m){
            if(workerStatus!=null)workerStatus.setText(m.what==2?"Python worker ready":"Python worker failed");
        }
    });
    private static final String ORIGIN="https://mnml-profile.invalid";
    private int dp(float x){return Math.round(x*getResources().getDisplayMetrics().density);}
    @Override public void onCreate(Bundle state){
        super.onCreate(state);
        FrameLayout root=new FrameLayout(this);
        root.setBackgroundColor(0xff111111);
        if(android.os.Build.VERSION.SDK_INT>=30){
            getWindow().setDecorFitsSystemWindows(false);
            root.setOnApplyWindowInsetsListener((v,insets)->{
                Insets b=insets.getInsets(WindowInsets.Type.systemBars()|WindowInsets.Type.displayCutout());
                v.setPadding(b.left,b.top,b.right,b.bottom);return WindowInsets.CONSUMED;
            });
        }
        if("web".equals(getIntent().getStringExtra("mode"))){
            web=new WebView(this);web.setBackgroundColor(0xff111111);
            WebSettings s=web.getSettings();s.setJavaScriptEnabled(true);s.setDomStorageEnabled(true);
            s.setAllowFileAccess(false);s.setAllowContentAccess(false);s.setOffscreenPreRaster(false);
            web.setWebViewClient(new WebViewClient(){
                @Override public boolean shouldOverrideUrlLoading(WebView w,WebResourceRequest r){return true;}
                @Override public WebResourceResponse shouldInterceptRequest(WebView w,WebResourceRequest r){
                    String path=r.getUrl().getPath();
                    if(!ORIGIN.equals(r.getUrl().getScheme()+"://"+r.getUrl().getHost())||path==null||path.contains(".."))return blocked();
                    String file="/".equals(path)?"index.html":path.substring(1);
                    String type=file.endsWith(".js")?"application/javascript":file.endsWith(".css")?"text/css":file.endsWith(".ttf")?"font/ttf":"text/html";
                    try{return new WebResourceResponse(type,"UTF-8",getAssets().open("profile/"+file));}catch(IOException e){return blocked();}
                }
            });
            root.addView(web,new FrameLayout.LayoutParams(-1,-1));web.loadUrl(ORIGIN+"/");
        }else{
            // Same font, approximate spacing, labels and colors; icons are
            // deliberately simple in this isolated measurement prototype.
            ScrollView scroll=new ScrollView(this);
            LinearLayout content=new LinearLayout(this);content.setOrientation(LinearLayout.VERTICAL);content.setPadding(dp(16),dp(10),dp(16),0);
            Typeface font=Typeface.createFromAsset(getAssets(),"profile/shared/fonts/syne-mono-400.ttf");
            TextView brand=new TextView(this);brand.setText("mnml_");brand.setTextSize(20);brand.setTypeface(font);brand.setTextColor(Color.WHITE);
            content.addView(brand,new LinearLayout.LayoutParams(-1,dp(44)));
            TextView title=new TextView(this);title.setText("Apps");title.setTextSize(20);title.setTypeface(font);title.setTextColor(Color.WHITE);
            content.addView(title,new LinearLayout.LayoutParams(-1,dp(48)));
            String[] labels={"Device","Tools","RSS","Notes","Media Studio","Codes","NFC","Games"};
            String[] icons={"▯","◇","◔","▤","▱","▦","◉","⊕"};
            for(int i=0;i<labels.length;i++){
                LinearLayout row=new LinearLayout(this);row.setGravity(Gravity.CENTER_VERTICAL);row.setOrientation(LinearLayout.HORIZONTAL);
                TextView icon=new TextView(this),name=new TextView(this),arrow=new TextView(this);
                icon.setText(icons[i]);name.setText(labels[i]);arrow.setText("→");
                for(TextView t:new TextView[]{icon,name,arrow}){t.setTypeface(font);t.setTextColor(Color.WHITE);t.setTextSize(16);}
                row.addView(icon,new LinearLayout.LayoutParams(dp(26),-2));row.addView(name,new LinearLayout.LayoutParams(0,-2,1));row.addView(arrow,new LinearLayout.LayoutParams(dp(24),-2));
                content.addView(row,new LinearLayout.LayoutParams(-1,dp(52)));View line=new View(this);line.setBackgroundColor(0xff303030);content.addView(line,new LinearLayout.LayoutParams(-1,dp(1)));
            }
            String mode=getIntent().getStringExtra("mode");
            if("native-db".equals(mode)){
                TextView status=new TextView(this);status.setTextColor(Color.WHITE);
                try{ProfileNativeStore.verify(this);status.setText("Native SQLite contract PASS");}
                catch(Exception e){status.setText("Native SQLite contract FAIL: "+e.getMessage());}
                content.addView(status);
            }
            if("worker".equals(mode)){
                workerStatus=new TextView(this);workerStatus.setTextColor(Color.WHITE);workerStatus.setText("Starting Python worker");
                content.addView(workerStatus);
                Button release=new Button(this);release.setText("Release worker");release.setOnClickListener(v->{releaseWorker();workerStatus.setText("Worker released");});content.addView(release);
                connection=new android.content.ServiceConnection(){
                    @Override public void onServiceConnected(android.content.ComponentName name,android.os.IBinder binder){
                        try{android.os.Message m=android.os.Message.obtain(null,1);m.replyTo=replies;new android.os.Messenger(binder).send(m);}
                        catch(android.os.RemoteException e){workerStatus.setText("Python worker failed");}
                    }
                    @Override public void onServiceDisconnected(android.content.ComponentName name){if(workerStatus!=null&&bound)workerStatus.setText("Worker disconnected");}
                };
                bound=bindService(new android.content.Intent(this,ProfilePythonWorker.class),connection,BIND_AUTO_CREATE);
                if(!bound)workerStatus.setText("Python worker failed");
            }
            scroll.addView(content);root.addView(scroll,new FrameLayout.LayoutParams(-1,-1));
        }
        setContentView(root);root.requestApplyInsets();
    }
    private WebResourceResponse blocked(){return new WebResourceResponse("text/plain","UTF-8",404,"Not found",Collections.emptyMap(),null);}
    private void releaseWorker(){if(bound){bound=false;unbindService(connection);}}
    @Override protected void onDestroy(){releaseWorker();if(web!=null){((android.view.ViewGroup)web.getParent()).removeView(web);web.destroy();web=null;}super.onDestroy();}
}
