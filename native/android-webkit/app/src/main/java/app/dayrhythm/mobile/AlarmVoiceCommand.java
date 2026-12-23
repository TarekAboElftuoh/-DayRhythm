package app.dayrhythm.mobile;

/** Offline alarm recognizer supplied after the Egyptian command model is validated. */
interface AlarmVoiceCommand extends AutoCloseable {
    enum Action { DONE, SNOOZE, DISMISS }

    interface Factory {
        AlarmVoiceCommand open() throws Exception;
    }

    /** Reads 16 kHz mono PCM for this call only. Return null for unknown commands. */
    Action recognize(short[] samples) throws Exception;

    @Override
    default void close() throws Exception {}
}
