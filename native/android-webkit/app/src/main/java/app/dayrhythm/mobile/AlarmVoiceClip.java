package app.dayrhythm.mobile;

import java.util.Locale;

import app.dayrhythm.mobile.AlarmVoiceDecision.Reason;

/** What happened to one clip, for calibration in test mode. Numbers and fixed codes only, never audio or titles. */
record AlarmVoiceClip(int ms, double rms, double floor, AlarmVoiceEngine.Score score, Reason reason) {
    static AlarmVoiceClip of(short[] pcm, double floor, AlarmVoiceEngine.Score score, Reason reason) {
        return new AlarmVoiceClip(pcm.length * 1000 / VoiceFeatures.SAMPLE_RATE,
                VoiceFeatures.rms(pcm, 0, pcm.length), floor, score, reason);
    }

    /** One logcat line. A dash means the check did not run. */
    String line() {
        boolean scored = score != null && score.best() != null;
        return String.format(Locale.ROOT, "clip ms=%d rms=%.0f floor=%.0f bestWord=%s bestScore=%s runnerUpScore=%s"
                        + " margin=%s speakerCosine=%s decision=%s reason=%s", ms, rms, floor,
                scored ? score.best().name() : "-", scored ? number(score.command()) : "-",
                scored ? number(score.runnerUp()) : "-", scored ? number(score.command() - score.runnerUp()) : "-",
                scored ? number(score.speaker()) : "-", reason == Reason.MATCH ? "ACCEPT" : "REJECT", reason.name());
    }

    /** Empty for a match, which commit() announces. The ring itself can cause a refusal too. */
    String cue() {
        return reason.cue().isEmpty() ? "" : "لم يُقبل · " + reason.cue();
    }

    private static String number(float value) {
        return String.format(Locale.ROOT, "%.3f", value);
    }
}
