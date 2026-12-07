package local.pea.preview;

import android.app.*;
import android.content.Context;
import android.os.Bundle;
import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import org.json.*;
import static local.pea.preview.RuntimePilotSmoke.*;
import static local.pea.preview.RuntimeSchedulerSmoke.*;

final class RuntimeUpgradeSmoke {
    private static final String NOTE="00000000-0000-0000-0000-000000000001";
    private static final String DELETED="00000000-0000-0000-0000-000000000007";
    private static final String DEVICE_NOTE="00000000-0000-0000-0000-000000000008";
    private static byte[] read(InputStream raw,int limit)throws IOException{
        if(raw==null)return new byte[0];
        try(InputStream in=raw;ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buf=new byte[16384];int n;
            while((n=in.read(buf))!=-1){if(out.size()+n>limit)throw new IOException("Fixture response exceeds limit");out.write(buf,0,n);}
            return out.toByteArray();
        }
    }
    private static JSONObject json(File file)throws Exception{
        return new JSONObject(new String(read(new FileInputStream(file),2*1024*1024),StandardCharsets.UTF_8));
    }
    private static Response archive(String token,String app,String action,byte[] body)throws Exception{
        String path="/api/"+app.toLowerCase(java.util.Locale.ROOT)+"/"+action;
        HttpURLConnection conn=(HttpURLConnection)new URL(MainActivity.ORIGIN+path).openConnection(Proxy.NO_PROXY);
        try{
            conn.setRequestMethod("POST");conn.setConnectTimeout(5000);conn.setReadTimeout(30000);
            conn.setRequestProperty("Connection","close");conn.setRequestProperty("Cookie","pea_session="+token);
            conn.setRequestProperty("Origin",MainActivity.ORIGIN);conn.setRequestProperty("X-Local-"+app,"1");
            conn.setRequestProperty("Content-Type","application/json");
            if(action.equals("restore_file"))conn.setRequestProperty("X-Confirm-Restore","1");
            conn.setDoOutput(true);conn.setFixedLengthStreamingMode(body.length);
            try(OutputStream out=conn.getOutputStream()){out.write(body);}
            int code=conn.getResponseCode();
            return new Response(code,new String(read(code>=400?conn.getErrorStream():conn.getInputStream(),2*1024*1024),StandardCharsets.UTF_8));
        }finally{conn.disconnect();}
    }
    private static JSONObject ok(Response r,String label)throws Exception{
        if(r.code!=200)throw new AssertionError(label+" HTTP "+r.code);
        return new JSONObject(r.text);
    }
    private static byte[] bytes(JSONObject json){return json.toString().getBytes(StandardCharsets.UTF_8);}
    private static JSONObject note(String token,String id)throws Exception{
        return ok(request("POST","/api/planner/get",new JSONObject().put("id",id),token,null),"Note");
    }
    private static void sameRows(JSONArray expected,JSONArray actual,String key)throws Exception{
        if(expected.length()!=actual.length())throw new AssertionError("Row count "+key);
        java.util.Map<String,JSONObject> byKey=new java.util.HashMap<>();
        for(int i=0;i<actual.length();i++){JSONObject row=actual.getJSONObject(i);byKey.put(row.getString(key),row);}
        for(int i=0;i<expected.length();i++){
            JSONObject row=expected.getJSONObject(i),other=byKey.get(row.getString(key));
            if(other==null||!row.toString().equals(other.toString())){
                // JSONObject key order is not a data contract.
                if(other==null||row.length()!=other.length())throw new AssertionError("Missing or altered row "+key);
                java.util.Iterator<String> keys=row.keys();
                while(keys.hasNext()){String k=keys.next();if(!row.get(k).toString().equals(other.get(k).toString()))throw new AssertionError("Altered row "+key+"/"+k);}
            }
        }
    }
    private static void checkNotes(String token,JSONObject old,int count)throws Exception{
        JSONObject current=note(token,NOTE);
        if(!current.getString("title").equals("Legacy rich note")||current.getInt("revision")<2||current.getInt("pinned")!=1)
            throw new AssertionError("Rich note metadata");
        JSONObject exported=ok(archive(token,"Notes","backup_file",new byte[0]),"Notes export");
        JSONObject expected=old.getJSONObject("tables"),actual=exported.getJSONObject("tables");
        if(actual.getJSONArray("notes").length()!=count)throw new AssertionError("Notes count");
        sameRows(expected.getJSONArray("note_assets"),actual.getJSONArray("note_assets"),"id");
        // Fixture has one small streamed chunk; compare bytes and ownership.
        JSONArray chunks=actual.getJSONArray("note_audio_chunks"),oldChunks=expected.getJSONArray("note_audio_chunks");
        if(chunks.length()!=oldChunks.length()||!chunks.getJSONObject(0).getString("data").equals(oldChunks.getJSONObject(0).getString("data")))
            throw new AssertionError("Streamed audio changed");
        sameRows(expected.getJSONArray("note_templates"),actual.getJSONArray("note_templates"),"id");
        if(actual.getJSONArray("note_history").length()!=expected.getJSONArray("note_history").length())
            throw new AssertionError("Note history lost");
    }
    private static void checkRss(String token,JSONObject old)throws Exception{
        JSONObject state=ok(request("GET","/api/rss/state",null,token,null),"RSS state");
        if(state.getInt("total")!=1000||state.getInt("bookmarks")!=1||state.getInt("history")!=1)
            throw new AssertionError("Legacy RSS state");
        JSONObject actual=ok(archive(token,"RSS","backup_file",new byte[0]),"RSS export").getJSONObject("tables");
        JSONObject expected=old.getJSONObject("tables");
        sameRows(expected.getJSONArray("items"),actual.getJSONArray("items"),"id");
        sameRows(expected.getJSONArray("reader_rules"),actual.getJSONArray("reader_rules"),"id");
    }
    static void run(Instrumentation t,boolean rollbackSeed){
        Bundle out=new Bundle();Context app=t.getTargetContext();
        try{
            if(!BuildConfig.RUNTIME_RETIRE||!app.getPackageName().endsWith(".runtimepilot"))throw new SecurityException("Isolated fixture only");
            if(app.getPackageManager().getPackageInfo(app.getPackageName(),0).getLongVersionCode()!=108)throw new AssertionError("Expected updated version");
            File fixture=new File(app.getFilesDir(),"upgrade-fixture");
            if(!new File(fixture,"legacy-version").isFile())throw new AssertionError("Legacy installation not preserved");
            JSONObject oldNotes=json(new File(fixture,"notes.json")),oldRss=json(new File(fixture,"rss.json"));
            try(RuntimeClient client=new RuntimeClient(app)){
                String token=client.start(false,false);
                if(!"--".equals(client.loadedBackendsForTest()))throw new AssertionError("Legacy schedule should permit deferred DB loading");
                checkNotes(token,oldNotes,28);checkRss(token,oldRss);
                if(!note(token,DEVICE_NOTE).getString("title").equals("Legacy device write"))throw new AssertionError("Device write lost");
                if(request("POST","/api/planner/save",new JSONObject().put("id",DELETED).put("revision",0).put("title","Stale").put("blocks",new JSONArray()),token,null).code!=400)
                    throw new AssertionError("Legacy tombstone lost");
                UpgradeWebStorage.run(t,token,false);
                out.putString("installed_upgrade_database_assets_tombstone_and_origin","PASS");
                if(rollbackSeed){
                    JSONObject payload=note(token,DEVICE_NOTE).put("title","Candidate rollback commit");
                    JSONObject committed=ok(request("POST","/api/planner/save",payload,token,null),"Candidate write");
                    if(committed.getInt("revision")!=2)throw new AssertionError("Candidate revision");
                    UpgradeWebStorage.run(t,token,true,true);
                    out.putString("candidate_write_and_offline_storage","PASS");
                    t.finish(Activity.RESULT_OK,out);return;
                }

                if(ok(archive(token,"Notes","restore_file",bytes(oldNotes)),"Legacy Notes restore").getInt("notes")!=27||
                   ok(archive(token,"RSS","restore_file",bytes(oldRss)),"Legacy RSS restore").getInt("articles")!=1000)
                    throw new AssertionError("Legacy restore counts");
                checkNotes(token,oldNotes,27);checkRss(token,oldRss);
                out.putString("physical_legacy_backup_file_round_trip","PASS");

                JSONObject malformed=json(new File(fixture,"notes.json"));
                malformed.getJSONObject("tables").getJSONArray("notes").getJSONObject(0).put("title","Partial restore");
                malformed.getJSONObject("tables").getJSONArray("note_tags").put(new JSONObject().put("invalid","row"));
                int revision=note(token,NOTE).getInt("revision");
                if(archive(token,"Notes","restore_file",bytes(malformed)).code!=400||note(token,NOTE).getInt("revision")!=revision)
                    throw new AssertionError("Malformed Notes restore not atomic");
                JSONObject malformedRss=json(new File(fixture,"rss.json"));
                malformedRss.getJSONObject("tables").getJSONArray("feeds").getJSONObject(0).put("title","Partial restore");
                malformedRss.getJSONObject("tables").getJSONArray("reader_rules").put(new JSONObject().put("invalid","row"));
                if(archive(token,"RSS","restore_file",bytes(malformedRss)).code!=400)throw new AssertionError("Malformed RSS restore accepted");
                checkNotes(token,oldNotes,27);checkRss(token,oldRss);
                out.putString("physical_failed_restore_rollback","PASS");
            }
            retire(app);
            out.putString("updated_runtime_retired","PASS");
            out.putInt("legacy_version_code",100);out.putInt("updated_version_code",108);
            t.finish(Activity.RESULT_OK,out);
        }catch(Throwable failure){out.putString("failure",failure.toString());t.finish(Activity.RESULT_CANCELED,out);}
    }
}
