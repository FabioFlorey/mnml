package local.pea.preview;

public final class RuntimeRetirementPolicyTest {
  public static void main(String[] args) {
    long delay = RuntimeRetirementPolicy.FIRST_RETRY_MS;
    long[] expected = {1000, 2000, 4000, 8000, 10000};
    for (long value : expected) {
      if (delay != value) throw new AssertionError("Unexpected backoff");
      delay = RuntimeRetirementPolicy.nextDelay(delay);
    }
    long elapsed = 0;
    for (int i = 0; i < 1000; i++) {
      if (delay != RuntimeRetirementPolicy.MAX_RETRY_MS)
        throw new AssertionError("Retry frequency exceeded bound");
      elapsed += delay;
      delay = RuntimeRetirementPolicy.nextDelay(delay);
    }
    if (elapsed < 9 * 60 * 1000) throw new AssertionError("Long worker case absent");
    System.out.println("PASS: bounded retirement backoff remains available after long work");
  }
}
