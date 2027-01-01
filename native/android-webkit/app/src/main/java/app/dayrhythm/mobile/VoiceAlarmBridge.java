package app.dayrhythm.mobile;

import android.Manifest;
import android.app.Activity;
import android.app.Application;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.speech.SpeechRecognizer;
import android.webkit.WebView;

import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.util.Collections;

/** Contract 3.2, microphone permission for voice alarm commands. Only state reaches the trusted top-level page. */
final class VoiceAlarmBridge implements Application.ActivityLifecycleCallbacks {
    private static final String MIC = Manifest.permission.RECORD_AUDIO;
    private final Activity host;
    private final Context app;
    private final WebView web;
    private boolean resumed, destroyed, subscribed;

    static void attach(Activity activity, WebView web) {
        try {
            if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) {
                VoiceExit.BRIDGE.log("webview");
                return;
            }
            VoiceAlarmBridge bridge = new VoiceAlarmBridge(activity, web);
            WebViewCompat.addWebMessageListener(web, "DayRhythmVoice",
                    Collections.singleton("https://" + MainActivity.APP_HOST),
                    (view, message, origin, top, reply) -> {
                        if (!top || !MainWebViewFactory.isTrustedAppOrigin(origin)
                                || message.getType() != WebMessageCompat.TYPE_STRING) return;
                        bridge.receive(message.getData());
                    });
            activity.getApplication().registerActivityLifecycleCallbacks(bridge);
        } catch (RuntimeException | LinkageError ignored) {
            // WebView without listener support keeps the card hidden.
            VoiceExit.BRIDGE.log("attach");
        }
    }

    private VoiceAlarmBridge(Activity activity, WebView view) {
        host = activity;
        app = activity.getApplicationContext();
        web = view;
    }

    static boolean valid(Object version, Object op, int size) {
        return Integer.valueOf(1).equals(version) && size == 2
                && ("status".equals(op) || "mic.request".equals(op));
    }

    private String permission() {
        if (host.checkSelfPermission(MIC) == PackageManager.PERMISSION_GRANTED) return "granted";
        boolean asked = app.getSharedPreferences("voice_permission", 0).getBoolean("asked", false);
        return asked && !host.shouldShowRequestPermissionRationale(MIC) ? "blocked" : "denied";
    }

    private boolean supported() {
        return SpeechRecognizer.isRecognitionAvailable(app)
                || Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(app);
    }

    private void receive(String raw) {
        if (destroyed || raw == null || raw.length() > 256) return;
        try {
            JSONObject msg = new JSONObject(raw);
            if (!valid(msg.opt("v"), msg.opt("op"), msg.length())) return;
            if ("status".equals(msg.getString("op"))) {
                subscribed = true;
                emit();
            } else if (resumed) {
                if ("denied".equals(permission())) {
                    host.requestPermissions(new String[]{MIC}, 3921);
                    app.getSharedPreferences("voice_permission", 0).edit().putBoolean("asked", true).apply();
                } else emit();
            }
        } catch (Exception | LinkageError ignored) {
            VoiceExit.ERROR.log("bridge");
        }
    }

    private void emit() {
        if (destroyed) return;
        try {
            String url = web.getUrl();
            if (!resumed || url == null || !MainWebViewFactory.isTrustedAppOrigin(Uri.parse(url))) return;
            JSONObject data = new JSONObject().put("v", 1).put("supported", supported()).put("mic", permission())
                    .put("testMode", AlarmVoiceHub.TEST_MODE);
            web.evaluateJavascript("window.dispatchEvent(new CustomEvent('dayrhythm:voice-alarm',{detail:"
                    + data + "}));", null);
        } catch (Exception ignored) {}
    }

    public void onActivityResumed(Activity a) {
        if (a == host) { resumed = true; if (subscribed) emit(); }
    }
    public void onActivityPaused(Activity a) {
        if (a == host) resumed = false;
    }
    public void onActivityDestroyed(Activity a) {
        if (a != host) return;
        destroyed = true;
        host.getApplication().unregisterActivityLifecycleCallbacks(this);
    }
    public void onActivityCreated(Activity a, Bundle state) {}
    public void onActivityStarted(Activity a) {}
    public void onActivityStopped(Activity a) {}
    public void onActivitySaveInstanceState(Activity a, Bundle state) {}
}
