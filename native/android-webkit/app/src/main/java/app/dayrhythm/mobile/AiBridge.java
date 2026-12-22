package app.dayrhythm.mobile;

import android.webkit.WebView;

import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.Collections;

final class AiBridge {
    private static final int VERSION = 1;
    private static final String ALLOWED_ORIGIN = "https://" + MainActivity.APP_HOST;

    private AiBridge() {}

    static void attach(WebView webView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        WebViewCompat.addWebMessageListener(webView, "DayRhythmAi",
                Collections.singleton(ALLOWED_ORIGIN), (view, message, origin, isMainFrame, reply) -> {
                    if (!isMainFrame || !MainActivity.isTrustedAppOrigin(origin)
                            || message.getType() != WebMessageCompat.TYPE_STRING) return;
                    route(view, message.getData());
                });
    }

    private static void route(WebView webView, String data) {
        if (data == null) return;
        try {
            JSONObject request = new JSONObject(data);
            if (!"ai".equals(request.opt("type")) || !Integer.valueOf(VERSION).equals(request.opt("v"))) return;
            switch (request.optString("op")) {
                case "caps" -> sendCaps(webView);
                case "account.set" -> {
                    if (request.opt("uid") instanceof String uid) {
                        AiAccount.setUid(webView.getContext(), uid);
                    }
                }
                default -> { }
            }
        } catch (JSONException ignored) {
            // Ignore malformed messages.
        }
    }

    private static void sendCaps(WebView webView) throws JSONException {
        JSONObject engines = new JSONObject()
                .put("embed", false).put("llm", false).put("stt", false).put("voiceprint", false);
        JSONObject caps = new JSONObject()
                .put("v", VERSION).put("platform", "android").put("packs", new JSONArray())
                .put("engines", engines).put("reason", "engine_unavailable");
        // Navigation can happen between the request and script execution.
        webView.evaluateJavascript("if (window.location.origin === " + JSONObject.quote(ALLOWED_ORIGIN)
                + ") window.dispatchEvent(new CustomEvent('dayrhythm:ai-caps',{detail:" + caps + "}));", null);
    }
}
