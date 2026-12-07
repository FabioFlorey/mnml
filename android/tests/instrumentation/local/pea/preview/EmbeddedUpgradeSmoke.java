package local.pea.preview;

import android.app.Activity;
import android.app.Instrumentation;
import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.os.Bundle;
import java.io.*;
import java.nio.charset.StandardCharsets;
import org.json.*;
import static local.pea.preview.RuntimePilotSmoke.*;

/** Install-replace contract for the embedded runtime; synthetic IDs only. */
final class EmbeddedUpgradeSmoke {
    private static final String NOTE="00000000-0000-4000-8000-000000000101";
    private static final String ASSET="00000000-0000-4000-8000-000000000102";
    private static final String FEED="https://example.invalid/mnml-upgrade-fixture";
    static boolean isolated(Context app){
        return app.getPackageName().equals("local.pea.preview.verification");
    }
    static String start(Context app)throws Exception{
        if(!isolated(app))throw new SecurityException("Isolated verification only");
        java.lang.reflect.Method method=MainActivity.class.getDeclaredMethod("startRuntime",Context.class);
        method.setAccessible(true);
        return (String)method.invoke(null,app);
    }
    static JSONObject ok(Response r,String label)throws Exception{
        if(r.code!=200)throw new AssertionError(label+" HTTP "+r.code);
        return new JSONObject(r.text);
    }
    static JSONObject post(String token,String path,JSONObject body)throws Exception{
        return ok(request("POST",path,body,token,null),path);
    }
    private static JSONObject snapshot(String token)throws Exception{
        JSONObject note=post(token,"/api/planner/get",new JSONObject().put("id",NOTE));
        JSONObject out=new JSONObject();
        for(String key:new String[]{"id","title","blocks","tags","revision","pinned","assets"})out.put(key,note.get(key));
        JSONObject rss=ok(request("GET","/api/rss/state",null,token,null),"RSS state");
        JSONArray feeds=rss.getJSONArray("feeds");
        for(int i=0;i<feeds.length();i++){
            JSONObject feed=feeds.getJSONObject(i);
            if(FEED.equals(feed.optString("url"))){out.put("feed",feed.getString("title"));break;}
        }
        if(!out.has("feed"))throw new AssertionError("Synthetic RSS feed missing");
        return out;
    }
    static void run(Instrumentation t,boolean seed){
        Bundle out=new Bundle();Context app=t.getTargetContext();
        try{
            if(!isolated(app))throw new SecurityException("Isolated verification only");
            long version=app.getPackageManager().getPackageInfo(app.getPackageName(),0).getLongVersionCode();
            File marker=new File(app.getFilesDir(),"acceptance-upgrade.json");
            String token=start(app);
            if(seed){
                if(version!=109)throw new AssertionError("Expected previous isolated build 109");
                Bitmap image=Bitmap.createBitmap(4,4,Bitmap.Config.ARGB_8888);
                ByteArrayOutputStream buf=new ByteArrayOutputStream();
                image.eraseColor(Color.rgb(33,88,123));image.compress(Bitmap.CompressFormat.PNG,100,buf);image.recycle();
                JSONObject paragraph=new JSONObject().put("type","text").put("runs",new JSONArray().put(new JSONObject().put("text","Synthetic upgrade content").put("marks",new JSONArray())));
                JSONObject block=new JSONObject().put("type","image").put("asset",ASSET).put("size","medium").put("alt","Fixture");
                JSONObject data=new JSONObject().put("id",NOTE).put("revision",0).put("title","Upgrade fixture").put("blocks",new JSONArray().put(paragraph).put(block))
                    .put("tags",new JSONArray().put("acceptance")).put("assets",new JSONArray().put(new JSONObject().put("id",ASSET).put("mime","image/png").put("data",android.util.Base64.encodeToString(buf.toByteArray(),android.util.Base64.NO_WRAP))));
                JSONObject committed=post(token,"/api/planner/save",data);
                data.put("revision",committed.getInt("revision")).put("title","Upgrade fixture revised");
                post(token,"/api/planner/save",data);
                post(token,"/api/planner/pin",new JSONObject().put("id",NOTE).put("pinned",true));
                post(token,"/api/rss/preferences",new JSONObject().put("background",0).put("foreground",0));
                post(token,"/api/rss/feed",new JSONObject().put("url",FEED).put("title","Synthetic upgrade feed"));
                UpgradeWebStorage.run(t,token,true);
                JSONObject saved=snapshot(token);
                try(FileOutputStream file=new FileOutputStream(marker)){file.write(saved.toString().getBytes(StandardCharsets.UTF_8));file.getFD().sync();}
                out.putString("previous_isolated_data_and_origin_seeded","PASS");
            }else{
                if(version!=110||!marker.isFile())throw new AssertionError("Versioned install-replace fixture missing");
                JSONObject saved;
                try(InputStream in=new FileInputStream(marker);ByteArrayOutputStream bytes=new ByteArrayOutputStream()){
                    byte[] b=new byte[4096];int n;while((n=in.read(b))!=-1)bytes.write(b,0,n);
                    saved=new JSONObject(new String(bytes.toByteArray(),StandardCharsets.UTF_8));
                }
                JSONObject actual=snapshot(token);
                if(!saved.toString().equals(actual.toString()))throw new AssertionError("Upgrade changed committed fixture");
                UpgradeWebStorage.run(t,token,false);
                out.putString("installed_upgrade_109_to_110_database_asset_origin","PASS");
                JSONObject rss=ok(request("GET","/api/rss/state",null,token,null),"RSS fixture");
                JSONArray feeds=rss.getJSONArray("feeds");
                for(int i=0;i<feeds.length();i++){
                    JSONObject feed=feeds.getJSONObject(i);
                    if(FEED.equals(feed.optString("url")))post(token,"/api/rss/delete",new JSONObject().put("id",feed.getInt("id")));
                }
            }
            t.finish(Activity.RESULT_OK,out);
        }catch(Throwable failure){out.putString("failure",failure.toString());t.finish(Activity.RESULT_CANCELED,out);}
    }
}
