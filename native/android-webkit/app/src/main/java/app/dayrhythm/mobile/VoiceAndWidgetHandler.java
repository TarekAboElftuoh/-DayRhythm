package app.dayrhythm.mobile;

import android.app.Activity;
import android.content.Intent;
import android.speech.RecognizerIntent;
import android.webkit.WebView;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.concurrent.ExecutorService;

/** Home-screen widget intents, native voice input, and the web-initiated update check with its status events. */
final class VoiceAndWidgetHandler {
    private static final int REQ_VOICE_INPUT = 4401;

    private final MainActivity activity;
    private final ExecutorService executor;
    private final UpdateBannerController updates;

    VoiceAndWidgetHandler(MainActivity activity, ExecutorService executor, UpdateBannerController updates) {
        this.activity = activity;
        this.executor = executor;
        this.updates = updates;
    }

    // ── Home-screen widget + native voice input ─────────────────────────────────────
    static String readWidgetAction(Intent intent) {
        if (intent == null) return null;
        String a = intent.getStringExtra(MainActivity.EXTRA_WIDGET_ACTION);
        return ("chat".equals(a) || "voice".equals(a)) ? a : null;
    }

    /** App already open: switch to the chat (and start voice) without reloading the page. */
    void handleWidgetIntent(Intent intent, boolean appAlreadyRunning) {
        String action = readWidgetAction(intent);
        WebView webView = activity.webView();
        if (action == null || webView == null || !appAlreadyRunning) return;
        intent.removeExtra(MainActivity.EXTRA_WIDGET_ACTION);
        boolean voice = "voice".equals(action);
        webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('dayrhythm:open-assistant',{detail:{voice:" + voice + "}}));",
                null
        );
    }

    void launchVoiceRecognizer(String lang) {
        try {
            Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
            i.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang == null || lang.isEmpty() ? "ar-EG" : lang);
            i.putExtra(RecognizerIntent.EXTRA_PROMPT, "قول أمرك لـ Gemini");
            i.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1);
            activity.startActivityForResult(i, REQ_VOICE_INPUT);
        } catch (Exception e) {
            dispatchVoiceResult(null, "الإدخال الصوتي مش متاح على الجهاز ده.");
        }
    }

    private void dispatchVoiceResult(String text, String error) {
        WebView webView = activity.webView();
        if (webView == null) return;
        try {
            JSONObject detail = new JSONObject();
            if (text != null) detail.put("text", text);
            if (error != null) detail.put("error", error);
            webView.evaluateJavascript(
                    "window.dispatchEvent(new CustomEvent('dayrhythm:voice-result',{detail:" + detail + "}));",
                    null
            );
        } catch (Exception ignored) {
        }
    }

    void onActivityResult(int requestCode, int resultCode, Intent data) {
        if (requestCode != REQ_VOICE_INPUT) return;
        if (resultCode == Activity.RESULT_OK && data != null) {
            ArrayList<String> results = data.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS);
            String text = results != null && !results.isEmpty() ? results.get(0) : null;
            dispatchVoiceResult(text, text == null ? "مسمعتش حاجة — جرّب تاني." : null);
        } else {
            dispatchVoiceResult(null, null);
        }
    }

    // ── Update check requested by the web UI ────────────────────────────────────────
    void checkForUpdates() {
        dispatchUpdateStatusToWebView("checking", GitHubUpdater.getEffectiveLocalVersion(activity), "");
        executor.execute(() -> {
            GitHubUpdater.UpdateInfo info = GitHubUpdater.checkLatestRelease(activity);
            if (info != null && (info.hasUpdate || info.apkNeeded)) {
                if (info.hasUpdate && info.webOtaZipUrl != null && !info.webOtaZipUrl.isEmpty()) {
                    dispatchUpdateStatusToWebView("downloading", info.latestTag, "");
                    boolean ok = GitHubUpdater.downloadAndApplyWebOta(
                            activity,
                            info.webOtaZipUrl,
                            info.latestTag
                    );
                    if (ok) {
                        dispatchUpdateStatusToWebView("applied", info.latestTag, "");
                        activity.runOnUiThread(() -> {
                            updates.hideBanner();
                            updates.reloadFreshBundle("?ota=");
                        });
                        if (!info.apkNeeded) return;
                    }
                }
                if (info.apkNeeded && info.apkDownloadUrl != null && !info.apkDownloadUrl.isEmpty()) {
                    dispatchUpdateStatusToWebView("downloading", info.latestTag, "");
                    activity.runOnUiThread(() -> updates.downloadApk(info.latestTag, info.apkDownloadUrl));
                } else {
                    dispatchUpdateStatusToWebView("error", "", "تعذر تنزيل التحديث حالياً.");
                }
            } else {
                String curVer = GitHubUpdater.getEffectiveLocalVersion(activity);
                dispatchUpdateStatusToWebView("up_to_date", curVer, "");
            }
        });
    }

    private void dispatchUpdateStatusToWebView(String status, String version, String message) {
        activity.runOnUiThread(() -> {
            WebView webView = activity.webView();
            if (webView == null) return;
            try {
                org.json.JSONObject obj = new org.json.JSONObject();
                obj.put("status", status != null ? status : "");
                obj.put("version", version != null ? version : "");
                obj.put("message", message != null ? message : "");
                webView.evaluateJavascript(
                        "window.dispatchEvent(new CustomEvent('dayrhythm:update-status',{detail:" + obj.toString() + "}));",
                        null
                );
            } catch (Exception ignored) {
            }
        });
    }
}
