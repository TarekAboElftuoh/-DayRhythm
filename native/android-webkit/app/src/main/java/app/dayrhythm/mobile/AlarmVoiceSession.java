package app.dayrhythm.mobile;

import java.util.Arrays;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;
import java.util.function.LongSupplier;
import java.util.function.Predicate;

import app.dayrhythm.mobile.AlarmVoiceEngine.Command;

/** One fire, one owner. Closing never waits for inference. */
final class AlarmVoiceSession {
    final int id;
    final long fired;
    private final AtomicBoolean action;
    private final AtomicBoolean closed = new AtomicBoolean();
    private final LongSupplier clock;
    private final Predicate<String> eligible;
    private final Consumer<String> status;
    private final Runnable release;
    private volatile AlarmMicSource mic;

    AlarmVoiceSession(int id, long fired, AtomicBoolean action, LongSupplier clock,
            Predicate<String> eligible, Consumer<String> status, Runnable release) {
        this.id = id;
        this.fired = fired;
        this.action = action;
        this.clock = clock;
        this.eligible = eligible;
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

    void stop() {
        boolean first = closed.compareAndSet(false, true);
        closeMic(mic);
        if (!first) return;
        release.run();
        status.accept("");
    }

    boolean open(AlarmMicSource source) {
        mic = source;
        if (!active() || !eligible.test(null) || !active() || !source.start() || !active() || source.silenced()) {
            closeMic(source);
            stop();
            return false;
        }
        status.accept("سامعك");
        if (!active()) { stop(); status.accept(""); return false; }
        return true;
    }

    Command listen(AlarmVoiceEngine engine, byte[] print, Runnable duck) throws Exception {
        AlarmVoiceSegmenter segmenter = new AlarmVoiceSegmenter();
        short[] frame = new short[320];
        long nextDuck = 0;
        try {
            while (active()) {
                long now = clock.getAsLong();
                if (now >= nextDuck) {
                    if (!eligible.test(null) || mic.silenced() || !active()) return null;
                    duck.run();
                    nextDuck = now + 500;
                }
                int n = mic.read(frame);
                if (n < 0) return null;
                if (n == 0) {
                    Thread.sleep(10);
                    continue;
                }
                short[] clip = segmenter.push(frame, n);
                if (clip == null) continue;
                try {
                    if (!active() || mic.silenced()) return null;
                    Command accepted = AlarmVoiceDecision.accept(engine.score(clip, print));
                    if (accepted != null) return accepted;
                } finally {
                    Arrays.fill(clip, (short) 0);
                }
            }
            return null;
        } finally {
            Arrays.fill(frame, (short) 0);
        }
    }

    /** Called under the receiver's scheduler lock. A preview never consumes the buttons' action. */
    void commit(Command command, boolean testMode, Consumer<Command> dispatch) {
        if (command == null || !active() || mic == null || mic.silenced()
                || !eligible.test(command.name().toLowerCase(Locale.ROOT)) || !active()) return;
        if (!closed.compareAndSet(false, true)) return;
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
