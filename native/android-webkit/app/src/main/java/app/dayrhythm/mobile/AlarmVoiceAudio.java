package app.dayrhythm.mobile;

/** Alarm audio hooks for a listening session. Stub: the ring is untouched. */
final class AlarmVoiceAudio {
    private AlarmVoiceAudio() {}

    /** Keeps audio focus after the ring ends, until endSession. */
    static void beginSession(int notifId) {}

    /** Lowers this alert's ring until a SystemClock.elapsedRealtime() time. It expires by itself. */
    static void duck(int notifId, long untilElapsedMs) {}

    static void endSession(int notifId) {}
}
