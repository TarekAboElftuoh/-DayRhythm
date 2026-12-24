package app.dayrhythm.mobile;

import java.util.List;
import java.util.Map;

/** Tells whether the enrolled owner is speaking. Knows nothing about words, alerts or actions. */
interface AlarmVoiceEngine extends AutoCloseable {
    enum Command { DONE, SNOOZE, DISMISS }

    /** A saved voiceprint made by another model id must be enrolled again. */
    String modelId();

    /** Five 16 kHz mono clips per command in, an opaque voiceprint out. */
    byte[] enroll(Map<Command, List<short[]>> clips) throws Exception;

    /** Cosine between the clip and the owner's voice, or NaN when either one is unusable. */
    float speaker(short[] pcm16k, byte[] voiceprint, Command command) throws Exception;

    @Override
    void close();
}
