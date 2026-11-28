package local.pea.preview;

import java.io.IOException;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

public final class NfcPublicMemoryTest {
    static void check(boolean ok,String message){if(!ok)throw new AssertionError(message);}
    static byte[] typeHeader(int size,int access){
        byte[] v=new byte[16];v[12]=(byte)0xE1;v[13]=0x10;v[14]=(byte)size;v[15]=(byte)access;return v;
    }
    public static void main(String[] args){
        List<Integer> pages=new ArrayList<>();
        String r=NfcPublicMemory.type2(cmd->{
            check(cmd.length==2&&cmd[0]==0x30,"Only Type 2 READ");
            int p=cmd[1]&255;pages.add(p);
            if(p==0)return typeHeader(0x12,0);
            byte[] data=new byte[16];Arrays.fill(data,(byte)65);return data;
        },()->true,16);
        check(r.contains("Page 039: 41 41 41 41  |AAAA|")&&r.contains("Read 160 bytes"),"Honor declared geometry rather than Android's generic type hint");
        check(pages.equals(Arrays.asList(0,4,8,12,16,20,24,28,32,36)),pages.toString());
        pages.clear();
        r=NfcPublicMemory.type2(cmd->{int p=cmd[1]&255;pages.add(p);if(p==0)return typeHeader(3,0);return new byte[16];},()->true,0);
        check(pages.equals(Arrays.asList(0,4,6))&&r.contains("Read 40 bytes")&&!r.contains("Page 010:"),"Tail read stays within declared pages");
        r=NfcPublicMemory.type2(cmd->typeHeader(18,0xF0),()->true,0);
        check(r.contains("restricted read access")&&!r.contains("Page 004:"),"Respect advertised read protection");
        pages.clear();
        r=NfcPublicMemory.type2(cmd->{pages.add(cmd[1]&255);return new byte[16];},()->true,0);
        check(pages.size()==1&&r.contains("size not established"),"Unknown geometry not guessed");
        r=NfcPublicMemory.type2(cmd->{if(cmd[1]==0)return typeHeader(18,0);throw new IOException();},()->true,0);
        check(r.contains("Read 16 of 160 bytes"),"Partial read preserved");
        byte[] uid={1,2,3,4,5,6,7,(byte)0xE0};
        byte[] info={0,0x0F,1,2,3,4,5,6,7,(byte)0xE0,5,6,2,3,7};
        List<Integer> blocks=new ArrayList<>();
        r=NfcPublicMemory.vicinity(cmd->{
            if(cmd.length==2){check(cmd[0]==2&&cmd[1]==0x2B,"System info command");return info;}
            check(cmd.length==11&&cmd[0]==0x22&&cmd[1]==0x20,"Only addressed read single block");
            check(Arrays.equals(Arrays.copyOfRange(cmd,2,10),uid),"Addressed matching UID");
            blocks.add(cmd[10]&255);return new byte[]{0,65,66,67,68};
        },()->true,uid);
        check(blocks.equals(Arrays.asList(0,1,2))&&r.contains("Read 12 bytes")&&r.contains("|ABCD|"),"ISO 15693 geometry");
        r=NfcPublicMemory.vicinity(cmd->info,()->true,new byte[8]);
        check(r.contains("does not match"),"Reject mismatched tag");
        blocks.clear();
        r=NfcPublicMemory.vicinity(cmd->{if(cmd.length==2)return info;blocks.add(cmd[10]&255);return new byte[]{1,0x0F};},()->true,uid);
        check(blocks.equals(Arrays.asList(0))&&r.contains("Read 0 of 12 bytes"),"Stop on refused block");
        r=NfcPublicMemory.type2(cmd->{throw new AssertionError("Cancelled request");},()->false,0);
        check(r.contains("Read 0 of 16 bytes"),"Cancellation");
        System.out.println("PASS: Type 2 and ISO 15693 read-only protocol, geometry, access refusal, partial data and cancellation");
    }
}
