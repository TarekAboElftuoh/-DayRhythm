package app.dayrhythm.mobile;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;
import org.json.JSONTokener;

import java.io.File;
import java.nio.charset.StandardCharsets;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.ScheduledThreadPoolExecutor;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.function.Consumer;

final class LocalLlmEngine {
    static final String PACK_ID = "llm-qwen35-4b";
    private static final ScheduledThreadPoolExecutor WORKER = LocalAiWorker.create("DayRhythm LLM");
    private static final AtomicReference<Request> ACTIVE = new AtomicReference<>();
    private static volatile boolean hot;

    // Only the LLM worker accesses the model and its idle timer.
    private static long model;
    private static ScheduledFuture<?> idle;

    private LocalLlmEngine() {}

    static void updateThermalState(double temperatureC, boolean thermalGuard) {
        hot = temperatureC > 41.0 || thermalGuard;
    }

    static void submit(Context ctx, JSONObject json, Consumer<JSONObject> reply) {
        Request request = new Request(json.optString("reqId"), reply);
        if (!PACK_ID.equals(json.optString("packId", PACK_ID))) {
            request.finish("error", "pack_unavailable");
            return;
        }
        if (!ACTIVE.compareAndSet(null, request)) {
            request.finish("error", "busy");
            return;
        }
        WORKER.execute(() -> {
            String finish = "error";
            String error = null;
            try {
                finish = run(ctx, json, request);
            } catch (JSONException ignored) {
                error = "invalid_request";
            } catch (RuntimeException | LinkageError ignored) {
                error = "inference_failed";
                close();
            } finally {
                if (request.end()) {
                    finish = "abort";
                    error = null;
                }
                if (idle != null) idle.cancel(false);
                if (model != 0) idle = WORKER.schedule(LocalLlmEngine::close, 180, TimeUnit.SECONDS);
                ACTIVE.compareAndSet(request, null);
                request.finish(finish, error);
            }
        });
    }

    private static String run(Context ctx, JSONObject json, Request request) throws JSONException {
        if (!NativeLlm.isLoaded()) return "engine_unavailable";
        AiPackManifest.Pack pack = AiPackManifest.load(ctx).find(PACK_ID);
        if (pack == null || pack.candidate || pack.llm == null || !AiPackStore.isReady(ctx, pack)) {
            close();
            return "pack_unavailable";
        }
        if (isRinging()) return "alarm_active";
        JSONObject spec = pack.llm;
        String prompt = formatPrompt(spec.getString("profile"), json.getJSONArray("messages"));
        JSONObject schema = json.isNull("jsonSchema") ? new JSONObject() : json.getJSONObject("jsonSchema");
        int maxTokens = json.getInt("maxTokens");
        if (schema.toString().length() > 16384 || maxTokens < 1 || maxTokens > 1024) throw new JSONException("bounds");
        byte[] options = generationOptions(json, schema);

        String modelName = spec.getString("model");
        AiPackManifest.PackFile file = null;
        for (AiPackManifest.PackFile candidate : pack.files) {
            if (candidate.name.equals(modelName) && !candidate.unzip) file = candidate;
        }
        if (file == null) return "pack_unavailable";
        long cancellation = request.begin();
        if (cancellation == 0) return "abort";
        if (model == 0) {
            File path = AiPackStore.finalFile(ctx, pack, file);
            model = NativeLlm.load(path.getAbsolutePath(), cancellation);
            if (model == 0) return "model_load_failed";
        }
        int result = NativeLlm.generate(model, cancellation, prompt.getBytes(StandardCharsets.UTF_8),
                options, spec.getInt("ctx"), maxTokens, request);
        return switch (result) {
            case NativeLlm.STOP -> schema.length() == 0 || request.validJson() ? "stop" : "invalid_json";
            case NativeLlm.LENGTH -> "length";
            case NativeLlm.ABORT -> "abort";
            case NativeLlm.CONTEXT_FULL -> "context_length";
            default -> "inference_failed";
        };
    }

    private static Double number(JSONObject json, String... keys) {
        for (String key : keys) {
            if (json.opt(key) instanceof Number n && Double.isFinite(n.doubleValue())) return n.doubleValue();
        }
        return null;
    }

    private static byte[] generationOptions(JSONObject json, JSONObject schema) throws JSONException {
        JSONObject options = new JSONObject().put("jsonSchema", schema)
                .put("temperature", number(json, "temperature"))
                .put("top_p", number(json, "top_p"))
                .put("repeat_penalty", number(json, "repeat_penalty", "repeatPenalty"))
                .put("presence_penalty", number(json, "presence_penalty", "presencePenalty"))
                .put("top_k", number(json, "top_k", "topK"))
                .put("min_p", number(json, "min_p", "minP"));
        return options.toString().getBytes(StandardCharsets.UTF_8);
    }

    private static String formatPrompt(String profile, JSONArray messages) throws JSONException {
        if (!"qwen35".equals(profile) || messages.length() == 0 || messages.length() > 32) {
            throw new JSONException("Unsupported prompt");
        }
        StringBuilder prompt = new StringBuilder();
        for (int i = 0; i < messages.length(); i++) {
            JSONObject message = messages.getJSONObject(i);
            String role = message.getString("role");
            String content = message.getString("content");
            if (!("system".equals(role) || "user".equals(role) || "assistant".equals(role))
                    || prompt.length() + content.length() > 16384) throw new JSONException("Invalid message");
            prompt.append("<|im_start|>").append(role).append('\n')
                    .append(content.replace("<|", "<\u200B|").replace("<think>", "<\u200Bthink>")
                            .replace("</think>", "<\u200B/think>")).append("<|im_end|>\n");
        }
        return prompt.append("<|im_start|>assistant\n").toString();
    }

    private static boolean isRinging() {
        return AlarmAudioEngine.isRingingFor(AlarmAudioEngine.ringingNotifId);
    }

    static void abort(String id) {
        Request request = ACTIVE.get();
        if (request != null && (id == null || request.id.equals(id))) request.abort();
    }

    static void beforeDelete(Runnable delete) {
        abort(null);
        WORKER.execute(() -> {
            close();
            delete.run();
        });
    }

    private static void close() {
        if (idle != null) idle.cancel(false);
        idle = null;
        if (model != 0) NativeLlm.unload(model);
        model = 0;
    }

    private static final class Request implements NativeLlm.Stream {
        final String id;
        final Consumer<JSONObject> reply;
        final StringBuilder output = new StringBuilder();
        private long cancellation;
        private volatile boolean aborted;
        private String tail = "";

        Request(String id, Consumer<JSONObject> reply) {
            this.id = id;
            this.reply = reply;
        }

        synchronized long begin() {
            if (!aborted) cancellation = NativeLlm.createCancellation();
            return cancellation;
        }

        synchronized void abort() {
            aborted = true;
            if (cancellation != 0) NativeLlm.cancel(cancellation);
        }

        synchronized boolean end() {
            if (cancellation != 0) NativeLlm.destroyCancellation(cancellation);
            cancellation = 0;
            return aborted;
        }

        @Override public int threads() { return hot ? 2 : 4; }

        @Override public void onBytes(byte[] utf8, boolean last) {
            if (aborted) return;
            String text = new String(utf8, StandardCharsets.UTF_8);
            output.append(text);
            if (last) tail = text;
            else send(text, null, null);
        }

        boolean validJson() {
            try {
                JSONTokener tokener = new JSONTokener(output.toString());
                return tokener.nextValue() instanceof JSONObject && tokener.nextClean() == '\0';
            } catch (JSONException ignored) {
                return false;
            }
        }

        void finish(String reason, String error) {
            switch (reason) {
                case "stop", "length" -> send(tail, reason, error);
                case "abort" -> send("", reason, "aborted");
                case "error" -> send("", reason, error);
                default -> send("", "error", reason);
            }
        }

        private void send(String text, String finish, String error) {
            try {
                JSONObject event = new JSONObject().put("reqId", id)
                        .put("deltaText", text).put("done", finish != null);
                if (finish != null) event.put("finishReason", finish);
                if (error != null) event.put("error", error);
                reply.accept(event);
            } catch (JSONException ignored) {
                // Only strings and booleans are emitted.
            }
        }
    }
}
