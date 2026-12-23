package app.dayrhythm.mobile;

import android.content.Context;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;

import java.io.File;
import java.util.Arrays;
import java.util.Collections;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;

final class AlarmVoiceModels {
    private static final String PACK = "voice-owner";
    private static final String VAD = "silero_vad.onnx";
    private static final String SPEAKER = "wespeaker_en_voxceleb_resnet34_LM.onnx";

    private AlarmVoiceModels() {}

    static File verifiedDirectory(Context context) {
        AiPackManifest.Pack pack = AiPackManifest.load(context).find(PACK);
        if (!LocalAiWorker.isArm64() || pack == null || !AiPackStore.isReady(context, pack)) return null;
        return AiPackStore.verifyPack(context, pack) ? AiPackStore.packVersionDir(context, pack) : null;
    }

    private static OrtSession open(OrtEnvironment env, File directory, String file) throws OrtException {
        try (OrtSession.SessionOptions opts = new OrtSession.SessionOptions()) {
            opts.setIntraOpNumThreads(1);
            return env.createSession(new File(directory, file).getAbsolutePath(), opts);
        }
    }

    static final class Vad implements AutoCloseable {
        // The hash-pinned Sherpa Silero v4 export accepts 512-sample windows at 16 kHz.
        static final int WINDOW = 512;
        private final OrtEnvironment env = OrtEnvironment.getEnvironment();
        private final OrtSession session;
        private final float[][] input = new float[1][WINDOW];
        private float[][][] hidden = new float[2][1][64], cell = new float[2][1][64];

        Vad(File directory) throws OrtException {
            session = open(env, directory, VAD);
            if (!session.getInputNames().equals(new HashSet<>(Arrays.asList("x", "h", "c")))
                    || !session.getOutputNames().equals(new HashSet<>(Arrays.asList("prob", "new_h", "new_c")))) {
                session.close();
                throw new IllegalArgumentException("Unexpected Silero model signature");
            }
        }

        float probability(short[] pcm) throws OrtException {
            for (int i = 0; i < WINDOW; i++) input[0][i] = pcm[i] / 32768f;
            try (OnnxTensor x = OnnxTensor.createTensor(env, input);
                 OnnxTensor h = OnnxTensor.createTensor(env, hidden);
                 OnnxTensor c = OnnxTensor.createTensor(env, cell)) {
                Map<String, OnnxTensor> feeds = new HashMap<>();
                feeds.put("x", x);
                feeds.put("h", h);
                feeds.put("c", c);
                try (OrtSession.Result result = session.run(feeds)) {
                    wipeState();
                    hidden = (float[][][]) result.get("new_h").get().getValue();
                    cell = (float[][][]) result.get("new_c").get().getValue();
                    OnnxTensor output = (OnnxTensor) result.get("prob").get();
                    return output.getFloatBuffer().get();
                }
            } finally {
                Arrays.fill(input[0], 0);
            }
        }

        private void wipeState() {
            for (float[][] layer : hidden) Arrays.fill(layer[0], 0);
            for (float[][] layer : cell) Arrays.fill(layer[0], 0);
        }

        @Override public void close() throws OrtException {
            wipeState();
            session.close();
        }
    }

    static final class Speaker implements AutoCloseable {
        private final OrtEnvironment env = OrtEnvironment.getEnvironment();
        private final OrtSession session;

        Speaker(File directory) throws OrtException {
            session = open(env, directory, SPEAKER);
            String cmn = session.getMetadata().getCustomMetadata().get("feature_normalize_type");
            // Older exports omit this metadata. The WeSpeaker frontend still applies CMN.
            if (session.getNumInputs() != 1 || session.getNumOutputs() != 1
                    || (cmn != null && !cmn.isEmpty() && !WeSpeakerFeatures.NORMALIZATION.equals(cmn))) {
                session.close();
                throw new IllegalArgumentException("Unexpected WeSpeaker model signature");
            }
        }

        float[] embed(short[] pcm) throws OrtException {
            float[][] features = WeSpeakerFeatures.extract(pcm);
            try (OnnxTensor tensor = OnnxTensor.createTensor(env, new float[][][]{features});
                 OrtSession.Result result = session.run(Collections.singletonMap(
                         session.getInputNames().iterator().next(), tensor))) {
                float[] embedding = ((float[][]) result.get(0).getValue())[0];
                if (SpeakerGate.normalize(embedding)) return embedding;
                SpeakerGate.wipe(embedding);
                return null;
            } finally {
                for (float[] frame : features) Arrays.fill(frame, 0);
            }
        }

        @Override public void close() throws OrtException {
            session.close();
        }
    }
}
