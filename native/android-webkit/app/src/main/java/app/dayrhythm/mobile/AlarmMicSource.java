package app.dayrhythm.mobile;

/** 16 kHz mono PCM16 microphone. Callers check RECORD_AUDIO and VoiceAlarmPolicy before start(). */
interface AlarmMicSource extends AutoCloseable {
    /** False when the microphone cannot be opened. */
    boolean start();

    /** Never blocks. Samples read, 0 when none are ready, negative on error. */
    int read(short[] out);

    /** True when Android feeds this client silence, for example during a call. */
    boolean silenced();

    /** Idempotent and callable from any thread. */
    @Override
    void close();
}
