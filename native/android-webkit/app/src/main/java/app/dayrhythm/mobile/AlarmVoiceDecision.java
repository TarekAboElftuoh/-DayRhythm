package app.dayrhythm.mobile;

import app.dayrhythm.mobile.AlarmVoiceEngine.Command;

/**
 * The recognized words name the command, and the owner's voice allows it. Both must pass. The voice limits are
 * provisional: sessions stay in test mode until they are calibrated on the owner's real recordings.
 */
final class AlarmVoiceDecision {
    /** Why an utterance was accepted or not. The cue is the short Arabic text shown in test mode. */
    enum Reason {
        MATCH(""),
        WORD("كلام مش من الأوامر"),
        CONFLICT("أمرين مختلفين مع بعض"),
        NO_VOICE("الصوت قصير أو واطي"),
        SPEAKER("الصوت مش مطابق لبصمتك"),
        /** The recognizer used its own microphone, so there was no sound to compare. */
        UNVERIFIED("البصمة ما اتفحصتش");

        private final String cue;

        Reason(String cue) { this.cue = cue; }

        String cue() { return cue; }
    }

    private AlarmVoiceDecision() {}

    /** cosine is NaN when the sound had no usable voice. */
    static Reason voice(Command command, float cosine) {
        if (!Float.isFinite(cosine)) return Reason.NO_VOICE;
        // إلغاء drops the reminder, so it is the strictest.
        return cosine >= (command == Command.DISMISS ? 0.60f : 0.50f) ? Reason.MATCH : Reason.SPEAKER;
    }
}
