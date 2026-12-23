package app.dayrhythm.mobile;

/**
 * Turns a score into a command, or rejects it. The speaker, the command and its lead over the next
 * command must all pass. The numbers are provisional: sessions stay in test mode until they are
 * calibrated on the owner's real recordings.
 */
final class AlarmVoiceDecision {
    private AlarmVoiceDecision() {}

    /** Null means reject. */
    static AlarmVoiceEngine.Command accept(AlarmVoiceEngine.Score score) {
        if (score == null || score.best() == null) return null;
        return switch (score.best()) {
            case DONE, SNOOZE -> passes(score, 0.72f, 0.12f, 0.50f) ? score.best() : null;
            // إلغاء drops the reminder, so it is the strictest.
            case DISMISS -> passes(score, 0.80f, 0.20f, 0.60f) ? score.best() : null;
        };
    }

    private static boolean passes(AlarmVoiceEngine.Score s, float command, float margin, float speaker) {
        // Written as >= so that NaN fails every test.
        return Float.isFinite(s.command()) && Float.isFinite(s.runnerUp()) && Float.isFinite(s.speaker())
                && s.command() >= command && s.command() - s.runnerUp() >= margin && s.speaker() >= speaker;
    }
}
