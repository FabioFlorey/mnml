package local.pea.preview;

/** Bounded polling cadence; busy workers never exhaust a retirement attempt budget. */
final class RuntimeRetirementPolicy {
  static final long INITIAL_GRACE_MS = 1500;
  static final long FIRST_RETRY_MS = 1000;
  static final long MAX_RETRY_MS = 10000;

  private RuntimeRetirementPolicy() {}

  static long nextDelay(long delay) {
    return Math.min(MAX_RETRY_MS, Math.max(FIRST_RETRY_MS, delay) * 2);
  }
}
