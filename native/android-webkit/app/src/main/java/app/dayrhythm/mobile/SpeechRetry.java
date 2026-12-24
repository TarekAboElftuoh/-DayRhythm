package app.dayrhythm.mobile;

import android.speech.SpeechRecognizer;

/** What to do after each recognition ends. Rungs only go down. Only int constants from Android, so it runs in JVM tests. */
final class SpeechRetry {
    enum Rung {
        DEVICE_PIPE(AlarmSpeech.Path.PIPE), STANDARD_PIPE(AlarmSpeech.Path.PIPE),
        DIRECT(AlarmSpeech.Path.DIRECT), OUT(AlarmSpeech.Path.OUT);

        final AlarmSpeech.Path path;

        Rung(AlarmSpeech.Path path) { this.path = path; }
    }

    record Next(Rung rung, long delayMs) {}

    /**
     * Our own codes beside SpeechRecognizer.ERROR_*. STALLED: it stopped reading our audio. IGNORED: it listens, but
     * never read any of it. UNBOUND: it was never ready, which a cold start can cause once.
     */
    static final int RESULTS = 0, STALLED = -1, IGNORED = -2, UNBOUND = -3;
    private static final long PAUSE_MS = 150, MAX_PAUSE_MS = 1000;
    /** An utterance that ends sooner without a sound never really listened. */
    private static final long REAL_LISTEN_MS = 1000;

    private Rung rung;
    private int strikes;

    SpeechRetry(Rung first) {
        rung = first;
    }

    /** Where to begin. Without an on-device recognizer the standard one is enough. */
    static Rung first(boolean onDevice, boolean standard, boolean canPipe) {
        if (!onDevice && !standard) return Rung.OUT;
        if (!canPipe) return Rung.DIRECT;
        return onDevice ? Rung.DEVICE_PIPE : Rung.STANDARD_PIPE;
    }

    /** Only the on-device rung. Forced offline, the standard one fails too when the Arabic pack is absent. */
    static boolean offlineOnly(Rung rung) {
        return rung == Rung.DEVICE_PIPE;
    }

    /** The recognizer now uses its own microphone, whatever the reason was. */
    void direct() {
        rung = Rung.DIRECT;
        strikes = 0;
    }

    /** progressed: the recognizer heard a beginning of speech or gave text. */
    Next after(int code, long lastedMs, boolean progressed) {
        boolean normal = code == RESULTS || code == SpeechRecognizer.ERROR_NO_MATCH
                || code == SpeechRecognizer.ERROR_SPEECH_TIMEOUT;
        if (normal && (progressed || lastedMs >= REAL_LISTEN_MS) || code == STALLED && progressed) {
            strikes = 0;
            return new Next(rung, PAUSE_MS);
        }
        strikes++;
        boolean language = code == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED
                || code == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE;
        // Dropping our audio, and the speaker check with it, cannot repair any of these.
        boolean unrelated = language || code == SpeechRecognizer.ERROR_NETWORK
                || code == SpeechRecognizer.ERROR_NETWORK_TIMEOUT || code == SpeechRecognizer.ERROR_RECOGNIZER_BUSY
                || code == SpeechRecognizer.ERROR_TOO_MANY_REQUESTS;
        int limit = language || code == STALLED || code == IGNORED ? 1 : unrelated || rung == Rung.DIRECT ? 4 : 2;
        if (strikes >= limit) {
            strikes = 0;
            rung = switch (rung) {
                case DEVICE_PIPE -> Rung.STANDARD_PIPE;
                case STANDARD_PIPE -> unrelated ? Rung.OUT : Rung.DIRECT;
                case DIRECT, OUT -> Rung.OUT;
            };
            return new Next(rung, PAUSE_MS);
        }
        return new Next(rung, Math.min(MAX_PAUSE_MS, PAUSE_MS << strikes));
    }
}
