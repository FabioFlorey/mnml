package local.pea.preview;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import org.json.JSONArray;
import org.json.JSONObject;
import java.io.*;

/** Read-only native data-contract pilot on an isolated synthetic database.
 * Never opens or migrates a user's Notes database. */
final class ProfileNativeStore {
    static JSONObject read(Context c) throws Exception {
        File fixture=new File(c.getCacheDir(),"native-notes-fixture.sqlite3");
        try(InputStream in=c.getAssets().open("profile/notes-fixture.sqlite3");OutputStream out=new FileOutputStream(fixture)){
            byte[] buf=new byte[32768];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);
        }
        try(SQLiteDatabase db=SQLiteDatabase.openDatabase(fixture.getPath(),null,SQLiteDatabase.OPEN_READONLY|SQLiteDatabase.NO_LOCALIZED_COLLATORS)){
            if(db.getVersion()!=3)throw new IOException("Unsupported fixture schema");
            String id="11111111-1111-4111-8111-111111111111";
            JSONObject out=new JSONObject();
            try(Cursor row=db.rawQuery("SELECT id,title,blocks,folder,created,updated,revision,pinned FROM notes WHERE id=?",new String[]{id})){
                if(!row.moveToFirst())throw new IOException("Missing fixture");
                out.put("id",row.getString(0)).put("title",row.getString(1)).put("blocks",new JSONArray(row.getString(2)))
                    .put("folder",row.isNull(3)?JSONObject.NULL:row.getString(3)).put("created",row.getLong(4))
                    .put("updated",row.getLong(5)).put("revision",row.getInt(6)).put("pinned",row.getInt(7));
            }
            JSONArray tags=new JSONArray(),assets=new JSONArray();
            try(Cursor rows=db.rawQuery("SELECT tag FROM note_tags WHERE note_id=? ORDER BY tag COLLATE NOCASE",new String[]{id})){
                while(rows.moveToNext())tags.put(rows.getString(0));
            }
            try(Cursor rows=db.rawQuery("SELECT id,mime,length(data) FROM note_assets WHERE note_id=? ORDER BY id",new String[]{id})){
                while(rows.moveToNext())assets.put(new JSONObject().put("id",rows.getString(0)).put("mime",rows.getString(1)).put("size",rows.getLong(2)));
            }
            out.put("tags",tags).put("assets",assets);
            return out;
        }finally{fixture.delete();}
    }
    static void verify(Context context) throws Exception{
        JSONObject actual=read(context);
        String expected;
        try(InputStream in=context.getAssets().open("profile/notes-fixture.json");ByteArrayOutputStream out=new ByteArrayOutputStream()){
            byte[] buf=new byte[4096];int n;while((n=in.read(buf))!=-1)out.write(buf,0,n);expected=out.toString("UTF-8");
        }
        JSONObject reference=new JSONObject(expected);
        java.util.Iterator<String> keys=reference.keys();
        while(keys.hasNext()){
            String key=keys.next();
            if(!reference.get(key).toString().equals(actual.get(key).toString()))throw new IOException("Contract mismatch: "+key);
        }
    }
}
