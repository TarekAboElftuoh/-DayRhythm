package app.dayrhythm.mobile;

/**
 * Turns a score into a command, or rejects it. The speaker, the command and its lead over the next
 * command must all pass. The numbers are provisional: sessions stay in test mode until they are
 * calibrated on the owner's real recordings.
 */
final class AlarmVoiceDecision {
    /** Why a clip was accepted or not. The cue is the short Arabic text shown in test mode. */
    enum Reason {
        MATCH(""),
        NOT_SPEECH("صوت مش كلام"),
        NO_WORD("الصوت قصير أو واطي"),
        WORD("الكلمة مش واضحة"),
        MARGIN("قريبة من كلمة تانية"),
        SPEAKER("مش مطابق لبصمتك");

        private final String cue;

        Reason(String cue) { this.cue = cue; }

        String cue() { return cue; }
    }

    private AlarmVoiceDecision() {}

    /** Null means reject. */
    static AlarmVoiceEngine.Command accept(AlarmVoiceEngine.Score score) {
        return reason(score) == Reason.MATCH ? score.best() : null;
    }

    /** The first check that failed, or MATCH. */
    static Reason reason(AlarmVoiceEngine.Score score) {
        if (score == null || score.best() == null) return Reason.NO_WORD;
        return switch (score.best()) {
            case DONE, SNOOZE -> check(score, 0.72f, 0.12f, 0.50f);
            // إلغاء drops the reminder, so it is the strictest.
            case DISMISS -> check(score, 0.80f, 0.20f, 0.60f);
        };
    }

    private static Reason check(AlarmVoiceEngine.Score s, float command, float margin, float speaker) {
        // Written as !(x >= bar) so that NaN fails every test.
        if (!Float.isFinite(s.command()) || !(s.command() >= command)) return Reason.WORD;
        if (!Float.isFinite(s.runnerUp()) || !(s.command() - s.runnerUp() >= margin)) return Reason.MARGIN;
        return Float.isFinite(s.speaker()) && s.speaker() >= speaker ? Reason.MATCH : Reason.SPEAKER;
    }
}
