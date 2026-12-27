package app.dayrhythm.mobile;

import android.os.SystemClock;

/**
 * Carries an explicit PC test ring through the page, whose native alarm call has no test flag.
 * Only a keyless test_ring is an explicit test: the PC also tags real prayer and wake relays test_ring.
 */
final class TestRing {
    private static final long CLAIM_WINDOW_MS = 10_000L;
    private static String pendingTitle = "";
    private static long expiresAtMs;

    private TestRing() {}

    /** Call before handing a relayed alert to the page. */
    static synchronized void expect(boolean testRing, String occurrenceKey, String title) {
        if (!testRing || !occurrenceKey.isEmpty()) return;
        // The page moves the leading emoji into its own badge.
        pendingTitle = title.replaceFirst("^[^\\p{L}\\p{N}]+", "").trim();
        expiresAtMs = SystemClock.elapsedRealtime() + CLAIM_WINDOW_MS;
    }

    /** One-shot: true when this local fire is the test ring just handed to the page. */
    static synchronized boolean claim(String occurrenceKey, String title) {
        if (pendingTitle.isEmpty() || !occurrenceKey.isEmpty() || title == null
                || SystemClock.elapsedRealtime() > expiresAtMs || !title.contains(pendingTitle)) return false;
        pendingTitle = "";
        return true;
    }
}
