package app.dayrhythm.mobile;

import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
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
    private boolean pageReady;

    VoiceAndWidgetHandler(MainActivity activity, ExecutorService executor, UpdateBannerController updates) {
        this.activity = activity;
        this.executor = executor;
        this.updates = updates;
    }

    // ── Home-screen widget + native voice input ─────────────────────────────────────
    private static String rawWidgetAction(Intent intent) {
        if (intent == null) return null;
        String a = intent.getStringExtra(MainActivity.EXTRA_WIDGET_ACTION);
        if (a == null) return null;
        boolean known = "chat".equals(a) || "voice".equals(a) || "add_task".equals(a)
                || "open_habits".equals(a) || "open_schedule".equals(a)
                || "water".equals(a) || "focus".equals(a) || "next_dose".equals(a)
                || ((a.startsWith("open_task:") || a.startsWith("open_task_")) && a.length() > 10);
        return known ? a : null;
    }

    /** Encoded: MainActivity appends this straight to the cold-start URL as {@code ?action=}. */
    static String readWidgetAction(Intent intent) {
        String a = rawWidgetAction(intent);
        if (a == null) return null;
        // Consumed once: a recreate or a relaunch from Recents must not log another cup.
        intent.removeExtra(MainActivity.EXTRA_WIDGET_ACTION);
        boolean replay = (intent.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0;
        return replay && "water".equals(a) ? null : Uri.encode(a);
    }

    /** The page has its listeners: deliver a widget tap that arrived while it was still loading. */
    void pageReady() {
        if (pageReady) return;
        pageReady = true;
        handleWidgetIntent(activity.getIntent(), true);
    }

    /** App already open: hand the action to the page without reloading it. A booting page keeps it on the intent. */
    void handleWidgetIntent(Intent intent, boolean appAlreadyRunning) {
        String action = rawWidgetAction(intent);
        WebView webView = activity.webView();
        if (action == null || webView == null || !appAlreadyRunning || !pageReady) return;
        intent.removeExtra(MainActivity.EXTRA_WIDGET_ACTION);
        boolean voice = "voice".equals(action);
        String script = voice || "chat".equals(action)
                ? "window.dispatchEvent(new CustomEvent('dayrhythm:open-assistant',{detail:{voice:" + voice + "}}));"
                : "window.dispatchEvent(new CustomEvent('dayrhythm:widget-action',{detail:"
                        + JSONObject.quote(action) + "}));";
        webView.evaluateJavascript(script, null);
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
            // Asked for by hand: a downloaded update that waits for the next launch may start now.
            if (WebOtaExtractor.isStaged(activity)) {
                dispatchUpdateStatusToWebView("applied", GitHubUpdater.getEffectiveLocalVersion(activity), "");
                activity.runOnUiThread(() -> {
                    updates.hideBanner();
                    updates.reloadFreshBundle("?ota=");
                });
                return;
            }
            GitHubUpdater.UpdateInfo info = GitHubUpdater.checkLatestRelease(activity);
            if (info != null && (info.hasUpdate || info.apkNeeded)) {
                if (!info.apkNeeded && info.hasUpdate && info.webOtaZipUrl != null && !info.webOtaZipUrl.isEmpty()) {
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
                        return;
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
