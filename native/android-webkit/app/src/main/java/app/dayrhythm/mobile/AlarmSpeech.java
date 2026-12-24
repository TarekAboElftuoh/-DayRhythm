package app.dayrhythm.mobile;

import java.util.List;

/** Live Arabic speech to text. It knows nothing about commands, alerts or who is speaking. */
interface AlarmSpeech extends AutoCloseable {
    enum Kind { PARTIAL, FINAL, END_OF_SPEECH }

    /** Alternatives, best first. A FINAL without texts means the utterance ended with nothing more to add. */
    record Event(Kind kind, List<String> texts) {}

    /**
     * PIPE listens to our own microphone, so the same sound can be checked against the owner's voice. DIRECT needs
     * the recognizer's own microphone, so nobody can be verified. OUT means no recognizer works.
     */
    enum Path { PIPE, DIRECT, OUT }

    /** direct is allowed only after our own microphone was released. Repeated calls are harmless. */
    void start(boolean direct);

    Path path();

    /** ON_DEVICE or STANDARD, for the log. */
    String mode();

    /** Why the recognizer failed, such as err=13. Empty when it has not. */
    default String problem() { return ""; }

    /** Copies one microphone frame to the recognizer. Never blocks. */
    void feed(short[] pcm, int n);

    /** Null when nothing is new. */
    Event poll();

    @Override
    void close();
}
