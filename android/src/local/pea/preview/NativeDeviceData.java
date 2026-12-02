package local.pea.preview;

import android.content.Context;
import android.os.StatFs;
import org.json.*;
import java.io.*;
import java.time.Instant;
import java.util.*;

/** Native Device data provider, reusable by a feature-complete native UI.
 * Same field names and units as /api/monitor/status, no extra permissions. */
final class NativeDeviceData {
    static JSONObject snapshot(Context context)throws JSONException{
        AndroidSystem.initialize(context);
        StatFs fs=new StatFs(context.getFilesDir().getAbsolutePath());
        long total=fs.getTotalBytes(),free=fs.getAvailableBytes(),used=total-fs.getFreeBytes();
        return new JSONObject().put("timestamp",Instant.now().toString())
            .put("system",object(AndroidSystem.systemJson())).put("battery",object(AndroidSystem.batteryJson()))
            .put("memory",object(AndroidSystem.memoryJson())).put("network",object(AndroidSystem.networkJson()))
            .put("storage",new JSONObject().put("total",total).put("used",used).put("free",free))
            .put("uptime",AndroidSystem.uptimeSeconds()).put("cpu",cpu(new File("/sys/devices/system/cpu/cpufreq")));
    }
    private static Object object(String json)throws JSONException{
        Object value=new JSONTokener(json).nextValue();return value==null?JSONObject.NULL:value;
    }
    static JSONObject cpu(File root)throws JSONException{
        File[] entries=root.listFiles(f->f.getName().matches("policy[0-9]{1,6}"));
        JSONArray clusters=new JSONArray();
        if(entries!=null){
            Arrays.sort(entries,Comparator.comparingInt(f->Integer.parseInt(f.getName().substring(6))));
            for(File f:entries){
                try{
                    String list=read(new File(f,"related_cpus")).trim();
                    long current=Long.parseLong(read(new File(f,"scaling_cur_freq")).trim());
                    long maximum=Long.parseLong(read(new File(f,"cpuinfo_max_freq")).trim());
                    if(list.isEmpty()||maximum<=0||current<0)continue;
                    JSONArray cores=new JSONArray();
                    for(String core:list.split("\\s+")){if(!core.matches("[0-9]{1,6}"))throw new IOException("Invalid core");cores.put(core);}
                    clusters.put(new JSONObject().put("cores",cores).put("currentKHz",current).put("maxKHz",maximum));
                }catch(IOException|RuntimeException ignored){}
            }
        }
        return new JSONObject().put("clusters",clusters);
    }
    private static String read(File f)throws IOException{
        try(InputStream in=new FileInputStream(f)){
            byte[] buf=new byte[4096];int n=in.read(buf);
            if(n<=0)throw new IOException("Empty metric");
            return new String(buf,0,n,java.nio.charset.StandardCharsets.UTF_8);
        }
    }
}
