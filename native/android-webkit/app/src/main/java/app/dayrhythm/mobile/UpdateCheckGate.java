package app.dayrhythm.mobile;

/** Spaces out launch/resume release checks (GitHub allows 60 anonymous requests an hour). UI thread. */
final class UpdateCheckGate {
    private static final long MIN_GAP_MS = 60_000L;
    private long lastMs = -MIN_GAP_MS;

    boolean tryEnter(long nowMs) {
        if (nowMs - lastMs < MIN_GAP_MS) return false;
        lastMs = nowMs;
        return true;
    }
}
