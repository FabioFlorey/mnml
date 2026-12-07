package local.pea.preview;

/** Bounded uppercase hexadecimal display; preserves the existing byte limit. */
final class HexStrings {
  /** Prevent construction of this stateless formatter. */
  private HexStrings() {}

  /**
   * Format at most 512 bytes as uppercase hexadecimal; append original length when truncated and
   * return empty for null.
   */
  static String boundedUppercase(byte[] data) {
    if (data == null) return "";
    StringBuilder b = new StringBuilder();
    int n = Math.min(data.length, 512);
    final char[] chars = "0123456789ABCDEF".toCharArray();
    for (int i = 0; i < n; i++) {
      int x = data[i] & 255;
      b.append(chars[x >>> 4]).append(chars[x & 15]);
    }
    if (data.length > n) b.append("… (").append(data.length).append(" bytes)");
    return b.toString();
  }
}
