package app.dayrhythm.mobile;

/** Why voice did not open or stopped. Diagnostic only: VoiceAlarmPolicy and VoiceAlertGate make every decision. */
enum VoiceExit {
    // Alert rules
    MEDICINE("الأدوية بالأزرار بس"),
    KIND("الصوت مش متاح للنوع ده"),
    VIBRATE("الصوت واقف · وضع الهدوء"),
    MUTED("الصوت واقف · وقت هادي"),
    RING_MUTED("الصوت واقف · كتمت الرنة"),
    EXPIRED("انتهى وقت السماع"),
    NO_ALERT("التنبيه اتقفل"),
    // Phone and account
    NO_ACTIVITY("افتح التنبيه الأول"),
    PERMISSION("إذن الميكروفون مقفول"),
    IN_CALL("الميكروفون مشغول بمكالمة"),
    ACCOUNT("سجّل الدخول الأول"),
    BRIDGE(""),
    // Speech recognition
    RECOGNIZER("التعرف على الكلام مش متاح"),
    // Microphone
    MIC_START("الميكروفون ما فتحش"),
    MIC_SILENCED("أندرويد كاتم الميكروفون"),
    MIC_READ("الميكروفون وقف"),
    ERROR("حصل خطأ في الصوت"),
    // Normal ends
    CLOSED(""),
    HEARD("");

    private final String cue;

    VoiceExit(String cue) {
        this.cue = cue;
    }

    /** Text for the alert's status line. Outside a trial, only what the user can fix or wait out is said. */
    String line() {
        return AlarmVoiceHub.TEST_MODE || fixable() ? cue : "";
    }

    private boolean fixable() {
        return switch (this) {
            case PERMISSION, IN_CALL, ACCOUNT, RECOGNIZER, MIC_START, MIC_SILENCED, MIC_READ -> true;
            default -> false;
        };
    }

    /** A microphone that may open a moment later, unlike a rule or a missing permission. */
    boolean retryable() {
        return this == MIC_START || this == MIC_SILENCED || this == MIC_READ;
    }

    /** Session notes and recognized words, test mode only. Never a title, body, alert id or audio. */
    static void trace(String numbers) {
        if (AlarmVoiceHub.TEST_MODE) android.util.Log.i("DayRhythmVoice", numbers);
    }

    /** Fixed code only: never a title, body, alert id or audio. Android only, so JVM-tested classes must not call it. */
    void log(String where) {
        android.util.Log.i("DayRhythmVoice", "exit=" + name() + " at=" + where);
    }
}
