package local.pea.preview;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;
import android.provider.OpenableColumns;
import java.io.File;
import java.io.FileNotFoundException;

/** Non-exported, temporary capture files. External access requires a URI grant. */
public final class CaptureProvider extends ContentProvider {
    static final String AUTHORITY=BuildConfig.APPLICATION_ID+".capture";
    static boolean validName(String name){return name!=null&&name.matches("capture-[a-f0-9-]{36}\\.(jpg|mp4)");}
    static File directory(android.content.Context c){return new File(c.getCacheDir(),"pea-captures");}
    static Uri uri(File f){return new Uri.Builder().scheme("content").authority(AUTHORITY).appendPath(f.getName()).build();}
    private File file(Uri uri){
        if(!AUTHORITY.equals(uri.getAuthority())||uri.getPathSegments().size()!=1||!validName(uri.getLastPathSegment()))throw new IllegalArgumentException("Invalid capture URI");
        return new File(directory(getContext()),uri.getLastPathSegment());
    }
    @Override public boolean onCreate(){return true;}
    @Override public String getType(Uri uri){return file(uri).getName().endsWith(".jpg")?"image/jpeg":"video/mp4";}
    @Override public ParcelFileDescriptor openFile(Uri uri,String mode)throws FileNotFoundException{
        File f=file(uri);if(!f.isFile())throw new FileNotFoundException();
        return ParcelFileDescriptor.open(f,ParcelFileDescriptor.parseMode(mode));
    }
    @Override public Cursor query(Uri uri,String[] projection,String selection,String[] args,String sort){
        File f=file(uri);
        String[] columns=projection==null?new String[]{OpenableColumns.DISPLAY_NAME,OpenableColumns.SIZE}:projection;
        MatrixCursor cursor=new MatrixCursor(columns);
        if(f.isFile()){
            Object[] row=new Object[columns.length];
            for(int i=0;i<columns.length;i++){
                if(OpenableColumns.DISPLAY_NAME.equals(columns[i]))row[i]=f.getName();
                else if(OpenableColumns.SIZE.equals(columns[i]))row[i]=f.length();
            }
            cursor.addRow(row);
        }
        return cursor;
    }
    @Override public Uri insert(Uri uri,ContentValues values){throw new UnsupportedOperationException();}
    @Override public int update(Uri uri,ContentValues values,String selection,String[] args){throw new UnsupportedOperationException();}
    @Override public int delete(Uri uri,String selection,String[] args){throw new UnsupportedOperationException();}
}
