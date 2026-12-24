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
    /** Calibration lines for logcat. Set before hear(). */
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
    Command hear(Supplier<AlarmMicSource> mics, AlarmVoiceEngine engine, byte[] print,
            Consumer<Boolean> lowerRing, Pause pause) throws Exception {
        try {
            return hearUntilDone(mics, engine, print, lowerRing, pause);
        } catch (Exception | LinkageError broken) {
            fail(VoiceExit.ERROR); // named here, before the caller's own cleanup closes the session
            throw broken;
        }
    }

    private Command hearUntilDone(Supplier<AlarmMicSource> mics, AlarmVoiceEngine engine, byte[] print,
            Consumer<Boolean> lowerRing, Pause pause) throws Exception {
        long until = clock.getAsLong() + MIC_RETRY_MS, wait = FIRST_WAIT_MS;
        for (int attempt = 1; active(); attempt++) {
            if (open(mics.get())) {
                Command heard = listen(engine, print, lowerRing);
                if (heard != null) return heard;
                closeMic(mic);
            }
            if (!active()) break;
            VoiceExit why = lost == null ? VoiceExit.CLOSED : lost;
            if (!why.retryable() || attempt >= MAX_ATTEMPTS || clock.getAsLong() + wait > until) {
                fail(why);
                return null;
            }
            pause.sleep(wait);
            wait = Math.min(wait * 2, MAX_WAIT_MS);
        }
        stop();
        return null;
    }

    Command listen(AlarmVoiceEngine engine, byte[] print, Consumer<Boolean> lowerRing) throws Exception {
        AlarmVoiceSegmenter segmenter = new AlarmVoiceSegmenter();
        short[] frame = new short[320];
        long nextCheck = 0, lowUntil = clock.getAsLong() + LOW_RING_MS;
        boolean low = false;
        try {
            while (active()) {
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
                if (n == 0) {
                    Thread.sleep(10);
                    continue;
                }
                short[] clip = segmenter.push(frame, n);
                if (clip == null) continue;
                try {
                    if (mic.silenced()) lost = VoiceExit.MIC_SILENCED;
                    if (lost != null || !active()) return null;
                    Command accepted = judge(clip, segmenter.floor(), engine, print);
                    if (accepted != null) return accepted;
                } finally {
                    Arrays.fill(clip, (short) 0);
                }
            }
            return null;
        } finally {
            if (low) lowerRing.accept(false);
            Arrays.fill(frame, (short) 0);
            report.accept("listen " + segmenter.summary());
        }
    }

    /** Scores one clip and reports the outcome. In test mode a rejected word also says why on screen. */
    private Command judge(short[] clip, double floor, AlarmVoiceEngine engine, byte[] print) throws Exception {
        boolean speech = VoiceClip.speechLike(clip);
        AlarmVoiceEngine.Score score = speech ? engine.score(clip, print) : null;
        if (!active()) return null; // answered during the score, so there is nothing left to say
        AlarmVoiceDecision.Reason reason = speech ? AlarmVoiceDecision.reason(score) : AlarmVoiceDecision.Reason.NOT_SPEECH;
        AlarmVoiceClip result = AlarmVoiceClip.of(clip, floor, score, reason);
        report.accept(result.line());
        if (AlarmVoiceHub.TEST_MODE && !result.cue().isEmpty()) status.accept(result.cue());
        return AlarmVoiceDecision.accept(score);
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
            status.accept(switch (command) {
                case DONE -> "اختبار · تم";
                case SNOOZE -> "اختبار · تأجيل";
                case DISMISS -> "اختبار · إلغاء";
            });
        } else {
            status.accept("");
            dispatch.accept(command);
        }
    }
}
