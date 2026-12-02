package local.pea.preview;

import android.content.Context;
import android.database.Cursor;
import android.database.sqlite.SQLiteDatabase;
import java.io.File;

/** Read-only restoration of already-committed scheduling metadata.
 * Actual notification delivery, recurrence reconciliation and RSS refresh
 * remain in the existing backend. Never migrate or write user databases. */
final class NativeSchedule {
    static final class Plan {
        long reminder;
        int background;
        boolean wifi,charging,requiresRuntime;
    }
    static Plan plan(File directory,boolean notifications,long now){
        Plan plan=new Plan();
        try{
            File notes=new File(directory,"notes.sqlite3");
            if(notes.exists())try(SQLiteDatabase db=open(notes)){
                if(db.getVersion()!=3)throw new IllegalStateException("Unknown Notes schema");
                if(notifications){
                    // Exactly the existing scheduler's deadline expression.
                    try(Cursor c=db.rawQuery("SELECT MIN(MAX(COALESCE(snooze,next_due),retry_at)) FROM note_reminder_state WHERE COALESCE(snooze,next_due) IS NOT NULL",null)){
                        if(c.moveToFirst()&&!c.isNull(0))plan.reminder=c.getLong(0);
                    }
                    // Delivery can be due even when retry_at delays the alarm.
                    try(Cursor c=db.rawQuery("SELECT 1 FROM note_reminder_state WHERE COALESCE(snooze,next_due)<=? AND retry_at<=? LIMIT 1",new String[]{Long.toString(now),Long.toString(now)})){
                        plan.requiresRuntime=c.moveToFirst();
                    }
                    try(Cursor c=db.rawQuery("SELECT 1 FROM note_reminder_posted p LEFT JOIN note_reminder_state s USING(note_id,block_id) WHERE s.last_sent IS NULL LIMIT 1",null)){
                        plan.requiresRuntime|=c.moveToFirst();
                    }
                }
            }
            File rss=new File(directory,"rss.sqlite3");
            if(rss.exists())try(SQLiteDatabase db=open(rss)){
                try(Cursor c=db.rawQuery("SELECT key,value FROM reader_preferences WHERE key IN ('background','wifi_only','charging_only')",null)){
                    while(c.moveToNext()){
                        String key=c.getString(0);long value=c.getLong(1);
                        if("background".equals(key)){if(value<0||value>10080)throw new IllegalStateException("Invalid refresh interval");plan.background=(int)value;}
                        else if(value!=0&&value!=1)throw new IllegalStateException("Invalid constraint");
                        else if("wifi_only".equals(key))plan.wifi=value==1;
                        else if("charging_only".equals(key))plan.charging=value==1;
                    }
                }
                try(Cursor c=db.rawQuery("SELECT 1 FROM reader_alerts WHERE sent=0 LIMIT 1",null)){
                    plan.requiresRuntime|=c.moveToFirst();
                }
            }
            if(plan.reminder<0||plan.reminder>4102444800L+86400L||plan.reminder!=0&&plan.reminder<=now)plan.requiresRuntime=true;
        }catch(RuntimeException e){plan.requiresRuntime=true;}
        return plan;
    }
    private static SQLiteDatabase open(File file){
        return SQLiteDatabase.openDatabase(file.getPath(),null,SQLiteDatabase.OPEN_READONLY|SQLiteDatabase.NO_LOCALIZED_COLLATORS);
    }
    static boolean restore(Context context){
        Plan plan=plan(new File(context.getFilesDir(),"pea-data"),AndroidSystem.notificationsAllowed(),System.currentTimeMillis()/1000);
        if(plan.requiresRuntime)return false;
        AndroidSystem.scheduleReminder(plan.reminder);
        AndroidSystem.scheduleRss(plan.background,plan.wifi,plan.charging);
        return true;
    }
}
