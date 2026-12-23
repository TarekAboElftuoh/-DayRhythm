package app.dayrhythm.mobile;

import java.util.List;
import java.util.Map;

/** Scores one short utterance against the owner's enrolled commands. Knows nothing about alerts or actions. */
interface AlarmVoiceEngine extends AutoCloseable {
    enum Command { DONE, SNOOZE, DISMISS }

    /** command and runnerUp are the two best command scores; speaker is the owner check on the same clip. */
    record Score(Command best, float command, float runnerUp, float speaker) {}

    /** A saved voiceprint made by another model id must be enrolled again. */
    String modelId();

    /** Five 16 kHz mono clips per command in, an opaque voiceprint out. */
    byte[] enroll(Map<Command, List<short[]>> clips) throws Exception;

    /** Null means nothing usable was heard. */
    Score score(short[] pcm16k, byte[] voiceprint) throws Exception;

    @Override
    void close();
}
