package app.dayrhythm.mobile;

import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.function.LongSupplier;
import java.util.function.Supplier;

import app.dayrhythm.mobile.AlarmVoiceEngine.Command;

/** One fire, one owner. Closing never waits for inference. */
final class AlarmVoiceSession {
    /**
     * The ring is low from the first moment of listening, not after a sound is heard, so its own echo cannot decide
     * the volume. After this it returns to full, so a long ring still wakes a sleeper. Listening goes on in its gaps.
     */
    static final long LOW_RING_MS = 20_000L;
    /** A waking screen can refuse or silence the microphone for a moment. */
    static final long MIC_RETRY_MS = 2_000L;
    private static final long FIRST_WAIT_MS = 100L, MAX_WAIT_MS = 400L;
    private static final int MAX_ATTEMPTS = 8;

    interface Pause { void sleep(long ms) throws InterruptedException; }

    final int id;
    final long fired;
    private final AtomicBoolean action;
    private final AtomicBoolean closed = new AtomicBoolean();
    private final LongSupplier clock;
    /** Null means allowed. */
    private final Function<String, VoiceExit> gate;
    private final Consumer<String> status;
    private final Runnable release;
    private volatile AlarmMicSource mic;
    private volatile VoiceExit exit = VoiceExit.CLOSED;
    private volatile VoiceExit lost;
    /** Diagnostic lines for logcat. Set before hear(). */
    volatile Consumer<String> report = line -> {};

    AlarmVoiceSession(int id, long fired, AtomicBoolean action, LongSupplier clock,
            Function<String, VoiceExit> gate, Consumer<String> status, Runnable release) {
        this.id = id;
        this.fired = fired;
        this.action = action;
        this.clock = clock;
        this.gate = gate;
        this.status = status;
        this.release = release;
    }

    boolean active() {
        return !closed.get() && !action.get() && VoiceAlertGate.remainingMs(fired, clock.getAsLong()) > 0;
    }

    static void closeMic(AlarmMicSource source) {
        try {
            if (source != null) source.close();
        } catch (RuntimeException | LinkageError ignored) {}
    }

    /** Why the session ended. CLOSED until then. */
    VoiceExit exit() {
        return exit;
    }

    void stop() {
        end(VoiceAlertGate.remainingMs(fired, clock.getAsLong()) == 0 ? VoiceExit.EXPIRED : VoiceExit.CLOSED, "");
    }

    /** Ends with a visible reason. A later stop() keeps it. */
    void fail(VoiceExit why) {
        end(why, why.line());
    }

    private void end(VoiceExit why, String line) {
        boolean first = closed.compareAndSet(false, true);
        closeMic(mic);
        if (!first) return;
        exit = why;
        release.run();
        status.accept(line);
    }

    /** One attempt. On failure the microphone is closed, but the session stays open for another try. */
    boolean open(AlarmMicSource source) {
        mic = source;
        lost = refusal(source);
        if (lost == null) {
            status.accept("سامعك");
            if (active()) return true;
            status.accept("");
        }
        closeMic(source);
        return false;
    }

    private VoiceExit refusal(AlarmMicSource source) {
        VoiceExit rule = active() ? gate.apply(null) : VoiceExit.CLOSED;
        if (rule != null) return rule;
        if (!active()) return VoiceExit.CLOSED;
        if (!source.start()) return VoiceExit.MIC_START;
        return source.silenced() ? VoiceExit.MIC_SILENCED : null;
    }

    /** Listens until a command, a rule or the deadline. Microphone failures in the first seconds are retried. */
    Command hear(Supplier<AlarmMicSource> mics, AlarmSpeech speech, AlarmVoiceEngine engine, byte[] print,
            Consumer<Boolean> lowerRing, Pause pause) throws Exception {
        AlarmVoiceJudge judge = new AlarmVoiceJudge(engine, print, clock, this::active, report, status);
        try {
            return hearUntilDone(mics, speech, judge, lowerRing, pause);
        } catch (Exception | LinkageError broken) {
            fail(VoiceExit.ERROR); // named here, before the caller's own cleanup closes the session
            throw broken;
        } finally {
            judge.wipe();
        }
    }

    private Command hearUntilDone(Supplier<AlarmMicSource> mics, AlarmSpeech speech, AlarmVoiceJudge judge,
            Consumer<Boolean> lowerRing, Pause pause) throws Exception {
        long until = clock.getAsLong() + MIC_RETRY_MS, wait = FIRST_WAIT_MS;
        boolean streamed = false;
        for (int attempt = 1; active(); attempt++) {
            if (open(mics.get())) {
                streamed = true;
                Command heard = listen(speech, judge, lowerRing);
                if (heard != null) return heard;
                closeMic(mic);
                if (active() && speech.path() != AlarmSpeech.Path.PIPE) return withoutPipe(speech, judge, pause);
            }
            if (!active()) break;
            VoiceExit why = lost == null ? VoiceExit.CLOSED : lost;
            if (!why.retryable() || attempt >= MAX_ATTEMPTS || clock.getAsLong() + wait > until) {
                // Muted only once the recognizer started: it ignored our audio and took the microphone itself.
                if (streamed && why == VoiceExit.MIC_SILENCED) return withoutPipe(speech, judge, pause);
                fail(why);
                return null;
            }
            pause.sleep(wait);
            wait = Math.min(wait * 2, MAX_WAIT_MS);
        }
        stop();
        return null;
    }

    Command listen(AlarmSpeech speech, AlarmVoiceJudge judge, Consumer<Boolean> lowerRing) throws Exception {
        short[] frame = new short[320];
        long nextCheck = 0, lowUntil = clock.getAsLong() + LOW_RING_MS;
        boolean low = false;
        speech.start(false);
        try {
            while (active() && speech.path() == AlarmSpeech.Path.PIPE) {
                long now = clock.getAsLong();
                if (now >= nextCheck) {
                    lost = gate.apply(null);
                    if (lost == null && mic.silenced()) lost = VoiceExit.MIC_SILENCED;
                    if (lost != null || !active()) return null;
                    nextCheck = now + 500;
                    // Asked for again on every check: it expires by itself, so a stuck thread cannot keep the ring low.
                    if (now < lowUntil) lowerRing.accept(low = true);
                    else if (low) lowerRing.accept(low = false);
                }
                int n = mic.read(frame);
                if (n < 0) {
                    lost = VoiceExit.MIC_READ;
                    return null;
                }
                if (n > 0) {
                    judge.hear(frame, n);
                    speech.feed(frame, n);
                }
                Command heard = judge.next(speech);
                if (heard != null) return heard;
                if (n == 0) Thread.sleep(10);
            }
            return null;
        } finally {
            if (low) lowerRing.accept(false);
            Arrays.fill(frame, (short) 0);
        }
    }

    /**
     * The recognizer cannot use our audio. Its own microphone gives words but no voice to check, so this only shows
     * the words, in test mode, and never returns a command. It is short because it can pause the ring.
     */
    private Command withoutPipe(AlarmSpeech speech, AlarmVoiceJudge judge, Pause pause) throws Exception {
        closeMic(mic);
        judge.wipe(); // sound from before the switch belongs to no later word
        report.accept("extraAudioSourceFallback=true path=" + speech.path() + " speakerCheck=BYPASSED");
        VoiceExit refused = gate.apply(null);
        if (refused != null) fail(refused);
        if (active() && speech.path() != AlarmSpeech.Path.OUT && AlarmVoiceHub.TEST_MODE) {
            status.accept("سامعك · من غير فحص البصمة");
            speech.start(true);
            long until = clock.getAsLong() + LOW_RING_MS, nextCheck = clock.getAsLong() + 500;
            while (active() && clock.getAsLong() < until) {
                if (clock.getAsLong() >= nextCheck) {
                    VoiceExit rule = gate.apply(null);
                    if (rule != null) {
                        fail(rule);
                        return null;
                    }
                    nextCheck = clock.getAsLong() + 500;
                }
                if (speech.path() == AlarmSpeech.Path.OUT) break;
                judge.next(speech);
                pause.sleep(20);
            }
        }
        VoiceExit why = speech.path() == AlarmSpeech.Path.OUT ? VoiceExit.RECOGNIZER : VoiceExit.UNVERIFIED;
        String line = why.line(), problem = speech.problem(); // line is empty outside test mode
        if (active()) end(why, line.isEmpty() || problem.isEmpty() ? line : line + " · " + problem);
        stop();
        return null;
    }

    /** Called under the receiver's scheduler lock. A preview never consumes the buttons' action. */
    void commit(Command command, boolean testMode, Consumer<Command> dispatch) {
        if (command == null || !active() || mic == null) return;
        VoiceExit refused = mic.silenced() ? VoiceExit.MIC_SILENCED : gate.apply(command.name().toLowerCase(Locale.ROOT));
        if (refused != null) fail(refused);
        if (!active()) return;
        if (!closed.compareAndSet(false, true)) return;
        exit = VoiceExit.HEARD;
        boolean won = testMode || action.compareAndSet(false, true);
        closeMic(mic);
        release.run();
        if (!won) return;
        if (testMode) {
            status.accept("اختبار · " + AlarmVoiceJudge.name(command));
        } else {
            status.accept("");
            dispatch.accept(command);
        }
    }
}
