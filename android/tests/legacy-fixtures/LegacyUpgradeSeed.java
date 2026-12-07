package local.pea.preview;

import android.app.*;
import android.content.Context;
import android.os.Bundle;
import java.io.*;
import java.lang.reflect.Method;
import java.nio.charset.StandardCharsets;
import com.chaquo.python.Python;
import com.chaquo.python.PyObject;

/** Installed only in a v0.100 source-derived, separate-package fixture APK. */
final class LegacyUpgradeSeed {
    static void verifyRollback(Instrumentation t){
        Bundle out=new Bundle();Context app=t.getTargetContext();
        try{
            if(!app.getPackageName().equals("local.pea.preview.runtimepilot")||
                app.getPackageManager().getPackageInfo(app.getPackageName(),0).getLongVersionCode()!=109)
                throw new SecurityException("Isolated forward rollback fixture only");
            if(!new File(app.getFilesDir(),"upgrade-fixture/legacy-version").isFile())
                throw new AssertionError("Private files missing after package update");
            EmbeddedRuntime.prepare(app);
            Python python=Python.getInstance();
            PyObject notes=python.getModule("apps.planner.backend"),rss=python.getModule("apps.rss.backend"),json=python.getModule("json");
            if(new org.json.JSONObject(json.callAttr("dumps",notes.callAttr("state")).toString()).getInt("active")!=28||
               new org.json.JSONObject(json.callAttr("dumps",rss.callAttr("state")).toString()).getInt("total")!=1000)
                throw new AssertionError("Rollback dataset changed");
            PyObject id=json.callAttr("loads","{\"id\":\"00000000-0000-0000-0000-000000000008\"}");
            org.json.JSONObject note=new org.json.JSONObject(json.callAttr("dumps",notes.callAttr("action","get",id)).toString());
            if(note.getInt("revision")!=2||!"Candidate rollback commit".equals(note.getString("title")))
                throw new AssertionError("Candidate commit missing after rollback");
            Method start=MainActivity.class.getDeclaredMethod("startRuntime",Context.class);start.setAccessible(true);
            String token=(String)start.invoke(null,app);
            UpgradeWebStorage.run(t,token,false);
            UpgradeWebStorage.run(t,token,false,true);
            PyObject payload=json.callAttr("loads",note.put("title","Legacy rollback write").toString());
            if(new org.json.JSONObject(json.callAttr("dumps",notes.callAttr("action","save",payload)).toString()).getInt("revision")!=3)
                throw new AssertionError("Rollback could not write next revision");
            out.putString("isolated_package_forward_rollback","PASS");
            out.putString("candidate_commit_and_both_offline_drafts","PASS");
            out.putInt("post_rollback_revision",3);out.putInt("rollback_version_code",109);
            t.finish(Activity.RESULT_OK,out);
        }catch(Throwable failure){out.putString("failure",failure.toString());t.finish(Activity.RESULT_CANCELED,out);}
    }
    static void run(Instrumentation t,boolean verifyOnly){
        Bundle out=new Bundle();Context app=t.getTargetContext();
        try{
            if(!app.getPackageName().endsWith(".runtimepilot"))throw new SecurityException("Isolated fixture only");
            if(app.getPackageManager().getPackageInfo(app.getPackageName(),0).getLongVersionCode()!=100)throw new AssertionError("Not v0.100");
            if(verifyOnly){
                Method start=MainActivity.class.getDeclaredMethod("startRuntime",Context.class);start.setAccessible(true);
                String token=(String)start.invoke(null,app);
                UpgradeWebStorage.run(t,token,false);
                out.putString("legacy_origin_storage_after_process_restart","PASS");
                t.finish(Activity.RESULT_OK,out);return;
            }
            File data=new File(app.getFilesDir(),"pea-data");
            if(data.exists())throw new AssertionError("Fixture must start with empty app data");
            if(!data.mkdirs())throw new IOException("Fixture data directory");
            File expected=new File(app.getFilesDir(),"upgrade-fixture");
            if(!expected.mkdir())throw new IOException("Fixture metadata directory");
            for(String name:new String[]{"notes.sqlite3","rss.sqlite3","notes.json","rss.json"}){
                File dest=new File(name.endsWith(".sqlite3")?data:expected,name);
                try(InputStream in=t.getContext().getAssets().open(name);OutputStream file=new FileOutputStream(dest)){
                    byte[] buf=new byte[65536];int n;while((n=in.read(buf))!=-1)file.write(buf,0,n);
                }
            }
            PyObject module=EmbeddedRuntime.prepare(app);
            Python python=Python.getInstance();
            PyObject notes=python.getModule("apps.planner.backend"),rss=python.getModule("apps.rss.backend"),json=python.getModule("json");
            if(new org.json.JSONObject(json.callAttr("dumps",notes.callAttr("state")).toString()).getInt("active")!=27||
               new org.json.JSONObject(json.callAttr("dumps",rss.callAttr("state")).toString()).getInt("total")!=1000)
                throw new AssertionError("Legacy source could not read fixture DBs");
            PyObject payload=json.callAttr("loads","{\"id\":\"00000000-0000-0000-0000-000000000008\",\"revision\":0,\"title\":\"Legacy device write\",\"blocks\":[]}");
            if(new org.json.JSONObject(json.callAttr("dumps",notes.callAttr("action","save",payload)).toString()).getInt("revision")!=1)throw new AssertionError("Legacy write");
            Method start=MainActivity.class.getDeclaredMethod("startRuntime",Context.class);start.setAccessible(true);
            String token=(String)start.invoke(null,app);
            UpgradeWebStorage.run(t,token,true);
            try(FileOutputStream file=new FileOutputStream(new File(expected,"legacy-version"))){file.write("100".getBytes(StandardCharsets.US_ASCII));file.getFD().sync();}
            out.putString("legacy_v0100_database_write_and_origin_storage","PASS");out.putInt("legacy_notes",28);out.putInt("legacy_rss_items",1000);
            t.finish(Activity.RESULT_OK,out);
        }catch(Throwable failure){out.putString("failure",failure.toString());t.finish(Activity.RESULT_CANCELED,out);}
    }
}
