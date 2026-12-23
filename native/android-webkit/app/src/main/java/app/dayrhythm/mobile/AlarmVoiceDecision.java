package app.dayrhythm.mobile;

/** Turns a score into a command. Stub: rejects everything until thresholds are calibrated. */
final class AlarmVoiceDecision {
    private AlarmVoiceDecision() {}

    /** Null means reject. */
    static AlarmVoiceEngine.Command accept(AlarmVoiceEngine.Score score) {
        return null;
    }
}
