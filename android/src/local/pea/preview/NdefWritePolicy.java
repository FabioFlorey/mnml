package local.pea.preview;

/** Capacity and overwrite checks, independent of the Android NFC transport. */
final class NdefWritePolicy {
    static String check(boolean writable,int capacity,int size,boolean occupied,boolean replace) {
        if(!writable)return "Tag is read-only.";
        if(size>capacity)return "Message needs "+size+" bytes; tag has "+capacity+" bytes.";
        if(occupied&&!replace)return "Tag contains data. Enable Replace existing message to overwrite it.";
        return null;
    }
}
