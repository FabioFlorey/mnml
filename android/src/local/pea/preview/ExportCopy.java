package local.pea.preview;

import java.io.*;

/** A document is committed only when both streams have closed successfully. */
final class ExportCopy {
    interface Destination { OutputStream open() throws IOException; }
    static void copy(File source, Destination destination) throws IOException {
        try(InputStream in=new BufferedInputStream(new FileInputStream(source),256*1024);
            OutputStream out=destination.open()){
            if(out==null)throw new IOException("Destination unavailable");
            byte[] buf=new byte[256*1024];
            for(int n;(n=in.read(buf))!=-1;)out.write(buf,0,n);
            out.flush();
        }
    }
}
