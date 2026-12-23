package app.dayrhythm.mobile;

import android.app.ActivityManager;
import android.content.Context;
import android.webkit.WebView;

import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Collections;
import java.util.concurrent.CompletableFuture;
import java.util.function.Consumer;

final class AiBridge {
    private static final int VERSION = 1;
    private static final String ALLOWED_ORIGIN = "https://" + MainActivity.APP_HOST;
    // All reads and writes occur on the WebView thread.
    private static long accountEpoch;

    private AiBridge() {}

    static void attach(WebView webView) {
        AiPackController.attachWebView(webView);
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        WebViewCompat.addWebMessageListener(webView, "DayRhythmAi",
                Collections.singleton(ALLOWED_ORIGIN), (view, message, origin, isMainFrame, reply) -> {
                    if (!isMainFrame || !MainActivity.isTrustedAppOrigin(origin)
                            || message.getType() != WebMessageCompat.TYPE_STRING) return;
                    route(view, message.getData());
                });
    }

    static void dispatchEvent(WebView webView, String eventName, JSONObject detail) {
        // Navigation can happen between the request and script execution.
        webView.evaluateJavascript("if (window.location.origin === " + JSONObject.quote(ALLOWED_ORIGIN)
                + ") window.dispatchEvent(new CustomEvent(" + JSONObject.quote(eventName)
                + ",{detail:" + detail + "}));", null);
    }

    private static void route(WebView webView, String data) {
        if (data == null || data.length() > 220_000) return;
        try {
            JSONObject request = new JSONObject(data);
            if (!"ai".equals(request.opt("type")) || !Integer.valueOf(VERSION).equals(request.opt("v"))) return;
            Context ctx = webView.getContext();
            String packId = request.optString("packId", "");
            boolean allowMetered = request.optBoolean("allowMetered", false);
            switch (request.optString("op")) {
                case "caps" -> CompletableFuture.runAsync(() -> sendCaps(webView, ctx.getApplicationContext()));
                case "account.set" -> {
                    if (request.opt("uid") instanceof String uid && AiAccount.setUid(ctx, uid)) {
                        accountEpoch++;
                        LocalLlmEngine.abort(null);
                        AlarmVoiceGuard.stopOnAccountChange();
                    }
                }
                case "pack.status" -> AiPackController.handleStatus(ctx, packId);
                case "pack.download" -> AiPackController.handleDownload(ctx, packId, allowMetered);
                case "pack.pause" -> AiPackController.handlePause(ctx, packId);
                case "pack.resume" -> AiPackController.handleResume(ctx, packId, allowMetered);
                case "pack.verify" -> AiPackController.handleVerify(ctx, packId);
                case "pack.delete" -> AiPackController.handleDelete(ctx, packId);
                case "embed" -> resultTo(webView, "dayrhythm:local-embed-result").accept(new JSONObject()
                        .put("reqId", request.optString("reqId")).put("vectors", new JSONArray())
                        .put("latencyMs", 0).put("error", "engine_unavailable"));
                case "llm.prompt" -> LocalLlmEngine.submit(ctx.getApplicationContext(), request,
                        resultTo(webView, "dayrhythm:local-llm-chunk"));
                case "llm.abort" -> LocalLlmEngine.abort(request.optString("reqId"));
                case "vp.status", "vp.clear", "vp.enroll", "vp.cancel" -> handleVoiceprint(webView, request);
                default -> { }
            }
        } catch (JSONException ignored) {
            // Ignore malformed messages.
        }
    }

    private static void handleVoiceprint(WebView view, JSONObject request) {
        Context context = view.getContext().getApplicationContext();
        Object supplied = request.opt("uid");
        if (!(supplied instanceof String uid) || uid.isEmpty() || !uid.equals(AiAccount.getUid(context))) return;
        String op = request.optString("op");
        Consumer<JSONObject> reply = resultTo(view, "dayrhythm:voiceprint-status");
        if ("vp.clear".equals(op)) AlarmVoiceGuard.stopOnAccountChange();
        CompletableFuture.runAsync(() -> {
            String error = "vp.enroll".equals(op) ? "engine_unavailable" : null;
            float[] voiceprint;
            synchronized (AiAccount.class) {
                if (!uid.equals(AiAccount.getUid(context))) return;
                if ("vp.clear".equals(op) && !VoiceprintStore.clear(context, uid)) error = "clear_failed";
                voiceprint = VoiceprintStore.load(context, uid);
            }
            boolean enrolled = voiceprint != null;
            SpeakerGate.wipe(voiceprint);
            try {
                JSONObject status = new JSONObject().put("uid", uid).put("ready", enrolled)
                        .put("enrolledCount", enrolled ? 6 : 0);
                if (error != null) status.put("error", error);
                reply.accept(status);
            } catch (JSONException ignored) { }
        });
    }

    private static Consumer<JSONObject> resultTo(WebView webView, String event) {
        long epoch = accountEpoch;
        return result -> webView.post(() -> {
            if (epoch == accountEpoch) dispatchEvent(webView, event, result);
        });
    }

    private static void sendCaps(WebView webView, Context ctx) {
        try {
            boolean llm = NativeLlm.isLoaded();
            JSONObject engines = new JSONObject()
                    .put("embed", false).put("llm", llm).put("stt", false).put("voiceprint", AlarmVoiceGuard.isSupported());
            JSONObject caps = new JSONObject().put("v", VERSION).put("platform", "android")
                    .put("packs", AiPackController.getAllPackStatuses(ctx)).put("engines", engines);
            if (!llm) caps.put("reason", "engine_unavailable");
            long totalRamMb = readTotalRamMb(ctx);
            if (totalRamMb > 0L) caps.put("totalRamMb", totalRamMb);
            long freeDisk = AiPackStore.availableDiskBytes(ctx);
            if (freeDisk >= 0L) caps.put("freeDiskBytes", freeDisk);
            webView.post(() -> dispatchEvent(webView, "dayrhythm:ai-caps", caps));
        } catch (JSONException ignored) {
            // Only strings, booleans, numbers and pack data are emitted.
        }
    }

    private static long readTotalRamMb(Context ctx) {
        ActivityManager am = (ActivityManager) ctx.getSystemService(Context.ACTIVITY_SERVICE);
        if (am == null) return 0L;
        ActivityManager.MemoryInfo mi = new ActivityManager.MemoryInfo();
        am.getMemoryInfo(mi);
        return mi.totalMem / (1024L * 1024L);
    }
}
