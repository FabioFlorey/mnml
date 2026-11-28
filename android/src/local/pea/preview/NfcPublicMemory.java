package local.pea.preview;

import java.io.IOException;
import java.util.Arrays;
import java.util.Locale;
import java.util.function.BooleanSupplier;

/** Bounded, read-only NFC Forum Type 2 and ISO 15693 inspection.
 * Never authenticates, writes, guesses a key, or tries an unknown memory size.
 * The transport is injectable for protocol-level tests. */
final class NfcPublicMemory {
    interface Transport { byte[] exchange(byte[] command) throws IOException; }
    private NfcPublicMemory(){}
    private static int u(byte b){return b&255;}
    static String hex(byte[] b){
        StringBuilder s=new StringBuilder();
        for(byte v:b){if(s.length()>0)s.append(' ');s.append(String.format(Locale.ROOT,"%02X",u(v)));}
        return s.toString();
    }
    private static void row(StringBuilder out,String label,int index,byte[] data,int offset,int size){
        out.append(label).append(String.format(Locale.ROOT,"%03d",index)).append(": ");
        out.append(hex(Arrays.copyOfRange(data,offset,offset+size))).append("  |");
        for(int i=offset;i<offset+size;i++){int v=u(data[i]);out.append(v>=32&&v<=126?(char)v:'.');}
        out.append("|\n");
    }
    private static byte[] read(Transport io,BooleanSupplier active,byte... cmd)throws IOException{
        if(!active.getAsBoolean())throw new IOException("Scan stopped");
        return io.exchange(cmd);
    }
    private static void incomplete(StringBuilder out,int count,int total){
        out.append("Read ").append(count).append(" of ").append(total).append(" bytes before the chip stopped responding or refused a read.\n");
    }
    // Known Ultralight user-area end page (exclusive), or 0 if unknown.
    static String type2(Transport io,BooleanSupplier active,int knownEnd){
        StringBuilder out=new StringBuilder("\nReadable Type 2 memory (hex | ASCII)\n");
        int count=0,total=16;
        try{
            byte[] header=read(io,active,(byte)0x30,(byte)0);
            if(header==null||header.length!=16)throw new IOException("Unexpected Type 2 response");
            for(int i=0;i<4;i++)row(out,"Page ",i,header,i*4,4);
            count=16;
            int end=knownEnd;
            if(u(header[12])==0xE1&&(u(header[13])>>4)==1){
                int access=u(header[15])>>4;
                if(access!=0){out.append("Capability container declares restricted read access.\n");return out.toString();}
                int declared=4+u(header[14])*2;
                if(declared>4&&declared<=256)end=declared;
                else {out.append("Invalid or unsupported capability-container geometry.\n");return out.toString();}
            }
            if(end<=4||end>256){out.append("User memory size not established; only the four discovery pages were read.\n");return out.toString();}
            total=end*4;
            int page=4;
            while(page<end){
                // READ returns four pages. Overlap the last window instead
                // of crossing the declared user-area boundary.
                int start=Math.min(page,end-4);
                byte[] data=read(io,active,(byte)0x30,(byte)start);
                if(data==null||data.length!=16)throw new IOException("Unexpected Type 2 response");
                for(;page<end&&page<start+4;page++){row(out,"Page ",page,data,(page-start)*4,4);count+=4;}
            }
            out.append("Read ").append(count).append(" bytes (discovery and declared user pages).\n");
        }catch(IOException|RuntimeException e){incomplete(out,count,total);}
        return out.toString();
    }
    private static boolean sameUid(byte[] a,byte[] b){
        if(a==null||b==null||a.length!=8||b.length!=8)return false;
        if(Arrays.equals(a,b))return true;
        for(int i=0;i<8;i++)if(a[i]!=b[7-i])return false;
        return true;
    }
    static String vicinity(Transport io,BooleanSupplier active,byte[] tagId){
        StringBuilder out=new StringBuilder("\nISO 15693 system information / readable memory\n");
        int count=0,total=0;
        try{
            // Read-only, unaddressed system-info request. Verify the returned
            // UID before making any addressed memory reads.
            byte[] info=read(io,active,(byte)0x02,(byte)0x2B);
            if(info==null||info.length<10||(u(info[0])&1)!=0)throw new IOException("System info unavailable");
            byte[] uid=Arrays.copyOfRange(info,2,10);
            if(!sameUid(uid,tagId)){out.append("System information UID does not match the detected tag.\n");return out.toString();}
            out.append("System info: ").append(hex(info)).append('\n');
            int flags=u(info[1]),p=10;
            if((flags&1)!=0){out.append("DSFID: ").append(u(info[p++])).append('\n');}
            if((flags&2)!=0){out.append("AFI: ").append(u(info[p++])).append('\n');}
            if((flags&4)==0||(flags&0xF0)!=0){out.append("Standard memory geometry unavailable.\n");return out.toString();}
            int blocks=u(info[p++])+1,rawSize=u(info[p++]);
            if((rawSize&0xE0)!=0){out.append("Unsupported memory geometry.\n");return out.toString();}
            int size=rawSize+1;
            if((flags&8)!=0)out.append("IC reference: ").append(u(info[p++])).append('\n');
            total=blocks*size;
            out.append("Memory geometry: ").append(blocks).append(" blocks × ").append(size).append(" bytes\n");
            byte[] cmd=new byte[11];cmd[0]=0x22;cmd[1]=0x20;System.arraycopy(uid,0,cmd,2,8);
            for(int i=0;i<blocks;i++){
                cmd[10]=(byte)i;
                byte[] reply=read(io,active,cmd);
                if(reply==null||reply.length!=size+1||(u(reply[0])&1)!=0)throw new IOException("Block refused");
                row(out,"Block ",i,reply,1,size);count+=size;
            }
            out.append("Read ").append(count).append(" bytes.\n");
        }catch(IOException|RuntimeException e){
            if(total==0)out.append("Standard system information unavailable or malformed.\n");
            else incomplete(out,count,total);
        }
        return out.toString();
    }
}
