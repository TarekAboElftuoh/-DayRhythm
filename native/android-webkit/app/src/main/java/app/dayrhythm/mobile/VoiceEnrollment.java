package app.dayrhythm.mobile;

import android.content.Context;

import java.util.ArrayList;
import java.util.Arrays;
import java.util.EnumMap;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.Executor;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;

import app.dayrhythm.mobile.AlarmVoiceEngine.Command;

/** Controller transitions on the UI thread. A single worker serializes capture, saving and deletion. */
final class VoiceEnrollment {
    static final class Samples {
        final EnumMap<Command, List<short[]>> clips = new EnumMap<>(Command.class);
        Samples() {
            for (Command c : Command.values()) clips.put(c, new ArrayList<>());
        }

        Command next() {
            for (Command c : Command.values()) if (count(c) < 5) return c;
            return null;
        }

        int count(Command c) { return clips.get(c).size(); }

        boolean add(Command c, short[] clip) {
            if (c == null || c != next() || clip == null) return false;
            clips.get(c).add(clip);
            return true;
        }

        void wipe() {
            for (List<short[]> group : clips.values()) {
                for (short[] clip : group) Arrays.fill(clip, (short) 0);
                group.clear();
            }
        }
    }

    interface Inputs {
        boolean available();
        AlarmMicSource newMic();
        AlarmVoiceEngine engine();
    }

    /** Just under the distance where other words start. A repeat beyond it could never be matched at alarm time. */
    private static final double MAX_REPEAT_DISTANCE = 4.2;

    /** One microphone: an alert must not listen while words are being recorded. */
    static volatile boolean running;

    private final Inputs inputs;
    private final Executor worker, ui;
    private final Consumer<String> update;
    private final AtomicReference<AlarmMicSource> mic = new AtomicReference<>();
    private volatile Samples run;
    /** Calibration lines for logcat. */
    private Consumer<String> report = line -> {};
    private VoiceprintStore store;
    private String phase = "idle";

    VoiceEnrollment(Context app, Executor worker, Executor ui, Consumer<String> update) {
        this(new Inputs() {
            public boolean available() { return AlarmVoiceHub.available(app); }
            public AlarmMicSource newMic() { return AlarmVoiceEngines.newMic(); }
            public AlarmVoiceEngine engine() { return AlarmVoiceEngines.openOrNull(app); }
        }, worker, ui, update);
        report = VoiceExit::trace;
    }

    VoiceEnrollment(Inputs inputs, Executor worker, Executor ui, Consumer<String> update) {
        this.inputs = inputs;
        this.worker = worker;
        this.ui = ui;
        this.update = update;
    }

    String phase() { return phase; }
    int count(Command c) { return run == null ? 0 : run.count(c); }

    void start(VoiceprintStore target) {
        cancel();
        store = target;
        run = new Samples();
        running = true;
        update.accept(null);
    }

    void cancel() {
        Samples old = run;
        run = null;
        running = false;
        phase = "idle";
        AlarmVoiceSession.closeMic(mic.getAndSet(null));
        if (old != null) worker.execute(old::wipe);
    }

    void record(Command command) {
        Samples samples = run;
        if (samples == null || command == null || command != samples.next() || !"idle".equals(phase)) {
            update.accept("failed");
            return;
        }
        phase = "recording";
        update.accept(null);
        worker.execute(() -> capture(samples, command));
    }

    private void capture(Samples samples, Command command) {
        AlarmVoiceSegmenter segmenter = new AlarmVoiceSegmenter();
        short[] frame = new short[320];
        short[] clip = null;
        AlarmMicSource source = null;
        String error = "mic_busy";
        try {
            if (run != samples || !inputs.available()) return;
            source = inputs.newMic();
            mic.set(source);
            if (run != samples || !source.start()) return;
            long started = System.nanoTime();
            int loud = 0;
            while (run == samples && System.nanoTime() - started < 5_000_000_000L) {
                if (source.silenced()) return;
                int n = source.read(frame);
                if (n < 0) return;
                if (n == 0) {
                    Thread.sleep(10);
                    continue;
                }
                if (VoiceFeatures.rms(frame, 0, n) > AlarmVoiceSegmenter.MIN_RMS) loud += n;
                clip = segmenter.push(frame, n);
                if (clip != null) break;
            }
            if (source.silenced() || !inputs.available()) return;
            AlarmVoiceSession.closeMic(source);
            error = clip == null ? (loud > 32000 ? "too_noisy" : "too_short")
                    : quality(clip, samples.clips.get(command));
            if (clip != null) report.accept(numbers(clip, samples.clips.get(command), command, error));
        } catch (Exception | LinkageError ignored) {
            error = "failed";
        } finally {
            mic.compareAndSet(source, null);
            AlarmVoiceSession.closeMic(source);
            Arrays.fill(frame, (short) 0);
            complete(samples, command, clip, error);
        }
    }

    private void complete(Samples samples, Command command, short[] clip, String error) {
        ui.execute(() -> {
            if (clip != null && (samples != run || error != null || !samples.add(command, clip)))
                Arrays.fill(clip, (short) 0);
            if (samples != run) return;
            phase = "idle";
            update.accept(error);
        });
    }

    static String quality(short[] clip, List<short[]> previous) {
        if (clip.length < 7200) return "too_short";
        int clipped = 0;
        for (short sample : clip) if (Math.abs((int) sample) >= 32760) clipped++;
        if (clipped > clip.length / 100) return "clipped";
        double tail = VoiceFeatures.rms(clip, clip.length - 3200, 3200);
        // Over the whole clip, so half a second of its own silence already pulls a short «تم» down.
        if (VoiceFeatures.rms(clip, 0, clip.length) < 2 * tail) return "too_noisy";
        float[][] features = VoiceFeatures.extract(clip);
        if (features == null) return "too_short";
        if (!VoiceClip.speechLike(clip)) return "too_noisy";
        // Reject a repeat that is far from every prior sample of this word.
        return previous.isEmpty() || nearest(features, previous) <= MAX_REPEAT_DISTANCE ? null : "mismatch";
    }

    private static double nearest(float[][] features, List<short[]> previous) {
        double nearest = Double.POSITIVE_INFINITY;
        for (short[] prior : previous) {
            nearest = Math.min(nearest, VoiceTemplateMatcher.distance(features, VoiceFeatures.extract(prior)));
        }
        return nearest;
    }

    /** Numbers and fixed codes only. nearest is Infinity for the first take of a word. */
    static String numbers(short[] clip, List<short[]> previous, Command word, String error) {
        return String.format(Locale.ROOT, "enroll word=%s ms=%d rms=%.0f tail=%.0f nearest=%.2f result=%s", word,
                clip.length / 16, VoiceFeatures.rms(clip, 0, clip.length),
                VoiceFeatures.rms(clip, Math.max(0, clip.length - 3200), Math.min(3200, clip.length)),
                nearest(VoiceFeatures.extract(clip), previous), error == null ? "ok" : error);
    }

    void finish() {
        Samples samples = run;
        VoiceprintStore target = store;
        if (samples == null || samples.next() != null || !"idle".equals(phase)) {
            update.accept("failed");
            return;
        }
        phase = "saving";
        update.accept(null);
        worker.execute(() -> {
            boolean saved = false;
            byte[] print = null;
            try (AlarmVoiceEngine engine = inputs.engine()) {
                if (engine != null && run == samples) {
                    print = engine.enroll(samples.clips);
                    saved = run == samples && target.save(engine.modelId(), print);
                }
            } catch (Exception | LinkageError ignored) {
                // Leave the previous voiceprint in place.
            } finally {
                if (print != null) Arrays.fill(print, (byte) 0);
                boolean success = saved;
                ui.execute(() -> {
                    if (samples != run) return;
                    phase = "idle";
                    if (success) cancel();
                    update.accept(success ? null : "failed");
                });
            }
        });
    }
}
