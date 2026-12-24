package app.dayrhythm.mobile;

import com.k2fsa.sherpa.onnx.LibraryLoader;
import com.k2fsa.sherpa.onnx.OnlineStream;
import com.k2fsa.sherpa.onnx.SpeakerEmbeddingExtractor;
import com.k2fsa.sherpa.onnx.SpeakerEmbeddingExtractorConfig;

import java.io.File;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;
import java.util.Map;
import java.util.concurrent.locks.ReentrantLock;

/**
 * Speaker check by sherpa-onnx, all on the phone. Word templates are still checked and saved at enrollment, to keep
 * the voiceprint format, but alarms no longer use them. It only scores: AlarmVoiceDecision accepts or rejects, and the session decides whether anything happens.
 */
final class SherpaVoiceEngine implements AlarmVoiceEngine {
    /** Also names the microphone source and clip padding. Bump it with any of them: old voiceprints then ask to re-enroll. */
    static final String MODEL_ID = "campplus-" + VoiceModelStore.SHA256.substring(0, 12) + "+cmvn24-pad15-recog-v2";

    /** Turns a clip into a voice vector. Null when the clip is too short. */
    interface Embedder {
        int dimensions();
        float[] embed(short[] pcm16k);
        void close();
    }

    private final Embedder embedder;
    private final ReentrantLock busy = new ReentrantLock();
    private volatile boolean closed;
    private boolean released;

    SherpaVoiceEngine(Embedder embedder) {
        this.embedder = embedder;
    }

    /** The file must come from VoiceModelStore.verifiedFile(). */
    static SherpaVoiceEngine open(File verifiedModel) {
        return new SherpaVoiceEngine(new SherpaEmbedder(verifiedModel));
    }

    /** Covers both halves: the speaker model and the template format. */
    @Override public String modelId() {
        return MODEL_ID;
    }

    @Override public byte[] enroll(Map<Command, List<short[]>> clips) {
        busy.lock();
        VoiceprintData print = new VoiceprintData();
        try {
            if (closed) throw new IllegalStateException("closed");
            for (Command command : Command.values()) {
                List<short[]> takes = clips == null ? null : clips.get(command);
                if (takes == null || takes.size() != VoiceprintData.CLIPS) throw unusable(command);
                List<float[][]> words = new ArrayList<>();
                print.templates.put(command, words);
                float[] average = new float[embedder.dimensions()];
                print.speaker.put(command, average);
                for (short[] take : takes) {
                    float[][] word = closed ? null : VoiceFeatures.extract(take);
                    if (word == null) throw unusable(command);
                    words.add(word);
                    float[] voice = voice(take);
                    if (voice == null) throw unusable(command);
                    for (int i = 0; i < average.length; i++) average[i] += voice[i];
                    Arrays.fill(voice, 0);
                }
                if (!normalize(average, average.length)) throw unusable(command);
            }
            return print.encode();
        } finally {
            print.wipe();
            unlock();
        }
    }

    private static IllegalArgumentException unusable(Command command) {
        return new IllegalArgumentException("unusable clips for " + command);
    }

    /**
     * The better of two references: the owner saying this very command, and the owner's average over all commands.
     * The second one is for words that were never enrolled, like «خلصت».
     */
    @Override public float speaker(short[] pcm16k, byte[] voiceprint, Command command) {
        busy.lock();
        VoiceprintData print = null;
        float[] voice = null, average = null;
        try {
            if (closed || pcm16k == null || pcm16k.length == 0) return Float.NaN;
            int size = embedder.dimensions();
            print = VoiceprintData.decode(voiceprint, size);
            voice = print == null ? null : voice(pcm16k);
            if (voice == null) return Float.NaN;
            average = new float[size];
            for (float[] owner : print.speaker.values()) {
                if (!normalize(owner, size)) return Float.NaN;
                for (int i = 0; i < size; i++) average[i] += owner[i];
            }
            float best = dot(print.speaker.get(command), voice);
            if (normalize(average, size)) best = Math.max(best, dot(average, voice));
            // A result that arrives after close belongs to a finished alert.
            return closed ? Float.NaN : best;
        } finally {
            if (print != null) print.wipe();
            if (voice != null) Arrays.fill(voice, 0);
            if (average != null) Arrays.fill(average, 0);
            unlock();
        }
    }

    private static float dot(float[] a, float[] b) {
        double sum = 0;
        for (int i = 0; i < a.length; i++) sum += (double) a[i] * b[i];
        return (float) sum;
    }

    private float[] voice(short[] pcm) {
        short[] padded = VoiceClip.forSpeaker(pcm); // enrollment and scoring both pass here
        try {
            float[] voice = embedder.embed(padded);
            return normalize(voice, embedder.dimensions()) ? voice : null;
        } finally {
            Arrays.fill(padded, (short) 0);
        }
    }

    /** Scales to unit length. False when the size is wrong or any value is not a real number. */
    private static boolean normalize(float[] vector, int dimensions) {
        if (vector == null || vector.length != dimensions) return false;
        double energy = 0;
        for (float value : vector) energy += (double) value * value;
        if (!Double.isFinite(energy) || energy <= 0) return false;
        double length = Math.sqrt(energy);
        for (int i = 0; i < vector.length; i++) vector[i] /= (float) length;
        return true;
    }

    /** Never waits: a score still running frees the native memory when it returns. */
    @Override public void close() {
        closed = true;
        releaseIfIdle();
    }

    private void unlock() {
        busy.unlock();
        if (closed) releaseIfIdle();
    }

    private void releaseIfIdle() {
        if (!busy.tryLock()) return;
        try {
            if (released) return;
            released = true;
            embedder.close();
        } finally {
            busy.unlock();
        }
    }

    private static final class SherpaEmbedder implements Embedder {
        static {
            // Load the packaged library ourselves. The jar's own loader also looks for desktop builds.
            LibraryLoader.setAutoLoadEnabled(false);
            System.loadLibrary("sherpa-onnx-jni");
        }

        private final SpeakerEmbeddingExtractor extractor;

        SherpaEmbedder(File model) {
            extractor = new SpeakerEmbeddingExtractor(SpeakerEmbeddingExtractorConfig.builder()
                    .setModel(model.getAbsolutePath()).setNumThreads(1).setDebug(false).setProvider("cpu").build());
        }

        @Override public int dimensions() {
            return extractor.getDim();
        }

        @Override public float[] embed(short[] pcm) {
            float[] samples = new float[pcm.length];
            for (int i = 0; i < pcm.length; i++) samples[i] = pcm[i] / 32768f;
            OnlineStream stream = extractor.createStream();
            try {
                stream.acceptWaveform(samples, VoiceFeatures.SAMPLE_RATE);
                stream.inputFinished();
                return extractor.isReady(stream) ? extractor.compute(stream) : null;
            } finally {
                stream.release();
                Arrays.fill(samples, 0);
            }
        }

        @Override public void close() {
            extractor.release();
        }
    }
}
