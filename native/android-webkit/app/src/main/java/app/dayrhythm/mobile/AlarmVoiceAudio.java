package app.dayrhythm.mobile;

import android.os.SystemClock;

/** Alarm audio hooks for a listening session. Only our own alarm player is lowered, never the phone volume. */
final class AlarmVoiceAudio {
    /** Same level as the system-focus duck. The ring is never silenced. */
    static final float DUCK_GAIN = 0.3f;
    static final long MAX_DUCK_MS = 2_500L;

    /** Session, duck and focus-hold bookkeeping. No Android here, so it runs in plain JVM tests. */
    static final class State {
        private int session = -1;
        private long duckUntil;
        private boolean focusHeld;

        synchronized void begin(int notifId) {
            session = notifId;
            duckUntil = 0;
        }

        synchronized boolean listening() {
            return session != -1;
        }

        /** Milliseconds until the duck ends, or 0 when the call is late, stale or for another alert. */
        synchronized long duck(int notifId, long until, long now) {
            if (notifId == -1 || notifId != session) return 0;
            duckUntil = Math.min(until, now + MAX_DUCK_MS);
            return Math.max(0, duckUntil - now);
        }

        synchronized float gain(int ringingNotifId, long now) {
            return session != -1 && session == ringingNotifId && now < duckUntil ? DUCK_GAIN : 1f;
        }

        /** The ring ran out by itself. True when a session on that alert still needs its audio focus. */
        synchronized boolean keepFocus(int notifId) {
            focusHeld = notifId != -1 && notifId == session;
            return focusHeld;
        }

        /** The ring was stopped on purpose or replaced, and its focus is gone. */
        synchronized void ringStopped() {
            duckUntil = 0;
            focusHeld = false;
        }

        /** True when the caller must now give up focus that outlived the ring. */
        synchronized boolean end(int notifId) {
            if (notifId == -1 || notifId != session) return false;
            boolean release = focusHeld;
            session = -1;
            duckUntil = 0;
            focusHeld = false;
            return release;
        }
    }

    static final State STATE = new State();
    private static final Runnable RESTORE = AlarmAudioEngine::refreshVolume;

    private AlarmVoiceAudio() {}

    /** Keeps audio focus after the ring ends, until endSession. */
    static void beginSession(int notifId) {
        STATE.begin(notifId);
    }

    /**
     * Lowers this alert's ring until a SystemClock.elapsedRealtime() time, at most 2.5 s away.
     * It expires by itself. Ignored outside this alert's session.
     */
    static void duck(int notifId, long untilElapsedMs) {
        long left = STATE.duck(notifId, untilElapsedMs, SystemClock.elapsedRealtime());
        if (left <= 0) return;
        AlarmAudioEngine.refreshVolume();
        // Not audioHandler: stopping a ring clears every callback there.
        AlarmAudioEngine.mainHandler.removeCallbacks(RESTORE);
        // A little late on purpose: a callback just before the expiry would leave the ring low.
        AlarmAudioEngine.mainHandler.postDelayed(RESTORE, left + 20);
    }

    /** Full ring volume again now, without waiting for the duck to expire. */
    static void restore(int notifId) {
        STATE.duck(notifId, 0, SystemClock.elapsedRealtime());
        AlarmAudioEngine.refreshVolume();
    }

    static void endSession(int notifId) {
        AlarmAudioEngine.endVoiceSession(notifId);
    }
}
