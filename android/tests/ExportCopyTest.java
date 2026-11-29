package local.pea.preview;

import java.io.*;
import java.nio.file.Files;
import java.util.Arrays;

public final class ExportCopyTest {
    private static void check(boolean value,String message){if(!value)throw new AssertionError(message);}
    private static final class Destination extends ByteArrayOutputStream {
        boolean closed, failWrite, failFlush, failClose;
        @Override public synchronized void write(byte[] b,int off,int len){
            if(failWrite)throw new IllegalStateException("write failed");
            super.write(b,off,len);
        }
        @Override public void flush() throws IOException {if(failFlush)throw new IOException("flush failed");}
        @Override public void close() throws IOException {closed=true;if(failClose)throw new IOException("close failed");}
    }
    public static void main(String[] args) throws Exception {
        File source=File.createTempFile("pea-export-test",".bin");
        try {
            byte[] data=new byte[700123];for(int i=0;i<data.length;i++)data[i]=(byte)i;
            Files.write(source.toPath(),data);
            Destination ok=new Destination();ExportCopy.copy(source,()->ok);
            check(ok.closed&&Arrays.equals(data,ok.toByteArray()),"bytes and successful close");
            for(int mode=0;mode<3;mode++){
                Destination bad=new Destination();bad.failWrite=mode==0;bad.failFlush=mode==1;bad.failClose=mode==2;
                boolean failed=false;
                try{ExportCopy.copy(source,()->bad);}catch(IOException|RuntimeException expected){failed=true;}
                check(failed&&bad.closed,"failed destination "+mode+" must not report success");
            }
            boolean missing=false;
            try{ExportCopy.copy(source,()->null);}catch(IOException expected){missing=true;}
            check(missing,"null destination");
            System.out.println("PASS: exact multi-chunk export, destination write/flush/close failure and null destination");
        } finally {source.delete();}
    }
}
