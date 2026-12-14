package app.dayrhythm.mobile;

/** Spaces out foreground release checks across activity recreations. UI thread. */
final class UpdateCheckGate {
    private static final long MIN_GAP_MS = 5 * 60_000L;
    private static long lastMs = -MIN_GAP_MS;

    boolean tryEnter(long nowMs) {
        if (nowMs - lastMs < MIN_GAP_MS) return false;
        lastMs = nowMs;
        return true;
    }
}
