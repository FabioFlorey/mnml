package local.pea.preview;

import android.content.Intent;
import android.net.Uri;
import android.util.Base64;
import java.io.*;
import java.util.UUID;

/** Stream exports into a private temporary file, then into a user-selected SAF destination. */
final class NativeExport {
    static final int REQUEST=20;
    private static final long LIMIT=1024L*1024L*1024L;
    private final MainActivity owner;
    private final File cache;
    private String token,name,mime;
    private File file;
    private OutputStream output;
    private long total,written,generation;
    private boolean picking,pickerLaunched,copying,destroyed;
    NativeExport(MainActivity activity) {
        owner=activity;
        cache=new File(activity.getCacheDir(),"pea-export");
        cache.mkdirs();
        File[] old=cache.listFiles();
        if(old!=null)for(File f:old)if(f.isFile()&&f.getName().matches("[a-f0-9-]+\\.tmp"))f.delete();
    }
    synchronized String begin(String filename,String contentType,long size,long generation){
        if(!owner.exportOwner(generation)||destroyed||token!=null||size<=0||size>LIMIT)return "";
        String safe=filename==null?"export":filename.replaceAll("[\\p{Cntrl}/\\\\]","_").trim();
        if(safe.isEmpty()||safe.equals(".")||safe.equals(".."))safe="export";
        if(safe.length()>160)safe=safe.substring(0,160);
        String kind=contentType!=null&&contentType.matches("[a-zA-Z0-9.+-]+/[a-zA-Z0-9.+-]+")?contentType:"application/octet-stream";
        try{
            token=UUID.randomUUID().toString();
            file=new File(cache,token+".tmp");
            output=new BufferedOutputStream(new FileOutputStream(file),256*1024);
            name=safe;mime=kind;total=size;written=0;this.generation=generation;
            return token;
        }catch(IOException|RuntimeException e){clean();return "";}
    }
    synchronized boolean append(String id,String chunk){
        if(!matches(id)||!owner.exportOwner(generation)||picking||copying||output==null||chunk==null||chunk.length()>350000)return false;
        try{
            byte[] data=Base64.decode(chunk,Base64.DEFAULT);
            if(data.length==0||data.length>262144||data.length>total-written)throw new IOException();
            output.write(data);written+=data.length;return true;
        }catch(IOException|RuntimeException e){clean();return false;}
    }
    synchronized boolean finish(String id){
        if(!matches(id)||!owner.exportOwner(generation)||picking||copying||written!=total||output==null)return false;
        try{
            output.close();output=null;picking=true;
            Intent i=new Intent(Intent.ACTION_CREATE_DOCUMENT).setType(mime).addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_TITLE,name);
            owner.runOnUiThread(()->{
                synchronized(NativeExport.this){
                    if(!matches(id)||!picking)return;
                    if(!owner.exportOwner(generation)){clean();return;}
                    if(!owner.exportPickerAllowed(generation)){report(false,"Export cancelled.");return;}
                    try{pickerLaunched=true;owner.chooseExport(i);}catch(RuntimeException e){report(false,"Unable to open the document picker.");}
                }
            });
            return true;
        }catch(IOException|RuntimeException e){clean();return false;}
    }
    synchronized void complete(Uri uri){
        if(!picking||!pickerLaunched||token==null)return;
        picking=pickerLaunched=false;
        if(uri==null){report(false,"Export cancelled.");return;}
        copying=true;File source=file;
        new Thread(()->{
            boolean ok=false;
            try{
                ExportCopy.copy(source,()->owner.getContentResolver().openOutputStream(uri,"w"));
                ok=true;
            }catch(IOException|RuntimeException ignored){}
            synchronized(NativeExport.this){report(ok,ok?"Saved.":"Unable to write the selected document.");}
        },"pea-export").start();
    }
    synchronized void cancel(String id){if(matches(id)&&!copying&&!pickerLaunched)clean();}
    // Native navigation is a second cleanup path if WebView never dispatches
    // pagehide. Do not abandon an already launched SAF picker or active copy.
    synchronized void cancelPreparation(){if(!copying&&!pickerLaunched)clean();}
    synchronized void cancelUnlaunched(){if(token!=null&&!copying&&!pickerLaunched)report(false,"Export cancelled.");}
    synchronized boolean busy(){return token!=null;}
    synchronized void destroy(){destroyed=true;if(!copying)clean();}
    private boolean matches(String id){return token!=null&&token.equals(id);}
    private void report(boolean ok,String message){String id=token;long page=generation;clean();if(id!=null&&!destroyed)owner.exportResult(page,id,ok,message);}
    private void clean(){
        if(output!=null)try{output.close();}catch(IOException|RuntimeException ignored){}
        output=null;
        if(file!=null)file.delete();
        file=null;token=name=mime=null;total=written=0;picking=pickerLaunched=copying=false;
    }
}
