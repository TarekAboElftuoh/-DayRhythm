package app.dayrhythm.mobile;

import android.content.Context;
import android.os.SystemClock;

import ai.onnxruntime.OnnxTensor;
import ai.onnxruntime.OrtEnvironment;
import ai.onnxruntime.OrtException;
import ai.onnxruntime.OrtSession;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.nio.LongBuffer;
import java.util.Arrays;
import java.util.HashMap;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.function.Consumer;

final class LocalEmbedEngine {
    static final String PACK_ID = "router-e5";
    private static final int DIMENSIONS = 384;
    private static final int MAX_TEXTS = 16;
    private static final ScheduledThreadPoolExecutor WORKER = LocalAiWorker.create("DayRhythm embed");
    private static final AtomicBoolean BUSY = new AtomicBoolean();

    // Only the embed worker accesses model state.
    private static OrtSession session;
    private static long tokenizer;
    private static ScheduledFuture<?> idle;

    private LocalEmbedEngine() {}

    static boolean isAvailable() {
        if (!LocalAiWorker.isArm64() || !NativeCore.isLoaded()) return false;
        try {
            OrtEnvironment.getEnvironment();
            return true;
        } catch (LinkageError | RuntimeException ignored) {
            return false;
        }
    }

    static void submit(Context ctx, JSONObject request, Consumer<JSONObject> reply) {
        String id = request.optString("reqId");
        long started = SystemClock.elapsedRealtime();
        JSONArray texts = request.optJSONArray("texts");
        String kind = request.optString("kind");
        if (texts == null || texts.length() == 0 || texts.length() > MAX_TEXTS
                || !("query".equals(kind) || "passage".equals(kind))) {
            respond(reply, id, started, new JSONArray(), "invalid_request");
            return;
        }
        if (!BUSY.compareAndSet(false, true)) {
            respond(reply, id, started, new JSONArray(), "busy");
            return;
        }
        WORKER.execute(() -> {
            JSONArray vectors = new JSONArray();
            String error = null;
            try {
                if (!isAvailable()) error = "engine_unavailable";
                else if (!ensureLoaded(ctx)) error = "pack_unavailable";
                else {
                    for (int i = 0; i < texts.length(); i++) {
                        Object text = texts.opt(i);
                        if (!(text instanceof String value) || value.length() > 8192) {
                            error = "invalid_request";
                            break;
                        }
                        vectors.put(embed(kind + ": " + value));
                    }
                }
            } catch (OrtException | JSONException | RuntimeException | LinkageError ignored) {
                error = "inference_failed";
                close();
            } finally {
                if (idle != null) idle.cancel(false);
                if (session != null) idle = WORKER.schedule(LocalEmbedEngine::close, 300, TimeUnit.SECONDS);
                BUSY.set(false);
            }
            respond(reply, id, started, error == null ? vectors : new JSONArray(), error);
        });
    }

    private static boolean ensureLoaded(Context ctx) throws OrtException {
        AiPackManifest.Pack pack = AiPackManifest.load(ctx).find(PACK_ID);
        if (pack == null || pack.candidate || !AiPackStore.isReady(ctx, pack)) {
            close();
            return false;
        }
        if (session != null) return true;
        File dir = AiPackStore.packVersionDir(ctx, pack);
        tokenizer = NativeCore.openTokenizer(new File(dir, "sentencepiece.bpe.model").getAbsolutePath());
        if (tokenizer == 0) throw new IllegalStateException("Tokenizer load failed");
        try (OrtSession.SessionOptions options = new OrtSession.SessionOptions()) {
            options.setIntraOpNumThreads(2);
            session = OrtEnvironment.getEnvironment().createSession(
                    new File(dir, "model_int8.onnx").getAbsolutePath(), options);
        }
        return true;
    }

    private static JSONArray embed(String text) throws OrtException, JSONException {
        int[] ids = NativeCore.tokenize(tokenizer, text.getBytes(StandardCharsets.UTF_8));
        if (ids == null) throw new IllegalStateException("Tokenization failed");
        long[] tokens = new long[ids.length];
        long[] mask = new long[ids.length];
        for (int i = 0; i < ids.length; i++) tokens[i] = ids[i];
        Arrays.fill(mask, 1); // One sequence per run, so there is no padding.
        long[] shape = {1, ids.length};
        OrtEnvironment env = OrtEnvironment.getEnvironment();
        try (OnnxTensor input = OnnxTensor.createTensor(env, LongBuffer.wrap(tokens), shape);
             OnnxTensor attention = OnnxTensor.createTensor(env, LongBuffer.wrap(mask), shape);
             OnnxTensor types = session.getInputNames().contains("token_type_ids")
                     ? OnnxTensor.createTensor(env, LongBuffer.wrap(new long[ids.length]), shape) : null) {
            HashMap<String, OnnxTensor> inputs = new HashMap<>();
            inputs.put("input_ids", input);
            inputs.put("attention_mask", attention);
            if (types != null) inputs.put("token_type_ids", types);
            try (OrtSession.Result result = session.run(inputs)) {
                Object hidden = result.get("last_hidden_state").orElse(null);
                if (!(hidden instanceof OnnxTensor tensor)) throw new IllegalStateException("Missing output");
                return pool(((float[][][]) tensor.getValue())[0], mask);
            }
        }
    }

    private static JSONArray pool(float[][] hidden, long[] mask) throws JSONException {
        double[] mean = new double[DIMENSIONS];
        long count = 0;
        for (int i = 0; i < hidden.length; i++) {
            if (mask[i] == 0) continue;
            count++;
            for (int j = 0; j < DIMENSIONS; j++) mean[j] += hidden[i][j];
        }
        if (count == 0) throw new IllegalStateException("Empty attention mask");
        double squareSum = 0;
        for (int j = 0; j < DIMENSIONS; j++) {
            mean[j] /= count;
            squareSum += mean[j] * mean[j];
        }
        double length = Math.sqrt(squareSum);
        if (!(length > 0) || !Double.isFinite(length)) throw new IllegalStateException("Invalid vector");
        JSONArray vector = new JSONArray();
        for (double value : mean) vector.put(value / length);
        return vector;
    }

    static void beforeDelete(Runnable delete) {
        WORKER.execute(() -> {
            close();
            delete.run();
        });
    }

    private static void close() {
        if (idle != null) idle.cancel(false);
        idle = null;
        if (session != null) {
            try {
                session.close();
            } catch (OrtException ignored) {
                // Release the tokenizer even if ORT reports a close failure.
            }
            session = null;
        }
        if (tokenizer != 0) NativeCore.closeTokenizer(tokenizer);
        tokenizer = 0;
    }

    private static void respond(Consumer<JSONObject> reply, String id, long started,
                                JSONArray vectors, String error) {
        JSONObject result = new JSONObject();
        try {
            result.put("reqId", id).put("vectors", vectors)
                    .put("latencyMs", SystemClock.elapsedRealtime() - started);
            if (error != null) result.put("error", error);
        } catch (JSONException ignored) {
            return;
        }
        reply.accept(result);
    }
}
