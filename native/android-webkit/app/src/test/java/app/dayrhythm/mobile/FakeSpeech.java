package app.dayrhythm.mobile;

import java.util.ArrayDeque;
import java.util.Deque;
import java.util.List;

/** A recognizer that says what the test tells it to. */
class FakeSpeech implements AlarmSpeech {
    final Deque<Event> events = new ArrayDeque<>();
    Path path = Path.PIPE;
    /** Once this many samples were fed, path becomes then, like a recognizer that refuses our audio. */
    int refuseAfter = Integer.MAX_VALUE;
    Path then = Path.DIRECT;
    String problem = "";
    int fed, piped, direct;

    static FakeSpeech partial(String... texts) {
        return new FakeSpeech().say(Kind.PARTIAL, texts);
    }

    FakeSpeech say(Kind kind, String... texts) {
        events.add(new Event(kind, List.of(texts)));
        return this;
    }

    @Override public void start(boolean ownMic) {
        if (ownMic) direct++;
        else piped++;
    }
    @Override public Path path() { return path; }
    @Override public String problem() { return problem; }
    @Override public String mode() { return "ON_DEVICE"; }
    @Override public void feed(short[] pcm, int n) {
        fed += n;
        if (fed >= refuseAfter) path = then;
    }
    @Override public Event poll() { return events.poll(); }
    @Override public void close() {}

}
