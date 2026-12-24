package app.dayrhythm.mobile;

import android.Manifest;
import android.app.Activity;
import android.app.Application;
import android.content.Context;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;

import androidx.webkit.WebMessageCompat;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.util.Collections;
import java.util.Locale;
import java.util.concurrent.Executor;
import java.util.concurrent.Executors;

import app.dayrhythm.mobile.AlarmVoiceEngine.Command;
import app.dayrhythm.mobile.AlarmVoiceEngines.ModelState;
import app.dayrhythm.mobile.VoiceprintStore.Status;

/** Contract 3.2. Only state and counts ever reach the trusted top-level page. */
final class VoiceAlarmBridge implements Application.ActivityLifecycleCallbacks {
    private static final Executor WORK = Executors.newSingleThreadExecutor();
    private static final String MIC = Manifest.permission.RECORD_AUDIO;
    private final Activity host;
    private final Context app;
    private final WebView web;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final VoiceEnrollment enrollment;
    private boolean resumed, destroyed, subscribed, saving;
    private int pct, revision;
    private ModelState model = ModelState.UNSUPPORTED;
    private Status stored = Status.EMPTY;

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
        enrollment = new VoiceEnrollment(app, WORK, main::post, this::onEnrollment);
    }

    private void onEnrollment(String error) {
        boolean finished = saving && "idle".equals(enrollment.phase());
        saving = "saving".equals(enrollment.phase());
        if (finished && error == null) refresh();
        else emit(error);
    }

    static boolean valid(Object version, Object op, Object command, int size) {
        if (!Integer.valueOf(1).equals(version) || !(op instanceof String name)) return false;
        return switch (name) {
            case "status", "mic.request", "model.download", "enroll.start", "enroll.cancel",
                    "enroll.finish", "delete" -> size == 2 && command == null;
            case "enroll.record" -> size == 3 && ("done".equals(command)
                    || "snooze".equals(command) || "dismiss".equals(command));
            default -> false;
        };
    }

    private String permission() {
        if (host.checkSelfPermission(MIC) == PackageManager.PERMISSION_GRANTED) return "granted";
        boolean asked = app.getSharedPreferences("voice_permission", 0).getBoolean("asked", false);
        return asked && !host.shouldShowRequestPermissionRationale(MIC) ? "blocked" : "denied";
    }

    private void receive(String raw) {
        if (destroyed || raw == null || raw.length() > 256) return;
        try {
            JSONObject msg = new JSONObject(raw);
            if (!valid(msg.opt("v"), msg.opt("op"), msg.opt("command"), msg.length())) return;
            String op = msg.getString("op");
            if ("status".equals(op)) { subscribed = true; refresh(); return; }
            if ("enroll.cancel".equals(op)) { cancel(); emit(null); return; }
            if (!resumed || model == ModelState.UNSUPPORTED) return;
            switch (op) {
                case "mic.request" -> {
                    if ("denied".equals(permission())) {
                        host.requestPermissions(new String[]{MIC}, 3921);
                        app.getSharedPreferences("voice_permission", 0).edit().putBoolean("asked", true).apply();
                    } else emit(null);
                }
                case "model.download" -> download();
                case "delete" -> {
                    cancel();
                    AlarmVoiceHub.stop(-1);
                    VoiceprintStore target = new VoiceprintStore(app);
                    WORK.execute(() -> {
                        boolean ok = target.delete();
                        main.post(() -> {
                            if (ok) refresh();
                            else emit("failed");
                        });
                    });
                }
                default -> {
                    if (model != ModelState.READY || !"granted".equals(permission())) {
                        (model != ModelState.READY ? VoiceExit.MODEL : VoiceExit.PERMISSION).log("enroll");
                        emit("failed");
                        return;
                    }
                    switch (op) {
                        case "enroll.start" -> {
                            AlarmVoiceHub.stop(-1);
                            enrollment.start(new VoiceprintStore(app));
                        }
                        case "enroll.record" -> enrollment.record(
                                Command.valueOf(msg.getString("command").toUpperCase(Locale.ROOT)));
                        case "enroll.finish" -> enrollment.finish();
                    }
                }
            }
        } catch (Exception | LinkageError ignored) {
            VoiceExit.ERROR.log("bridge");
            if (model == ModelState.DOWNLOADING) model = ModelState.ERROR;
            emit("failed");
        }
    }

    private void cancel() {
        saving = false;
        enrollment.cancel();
    }

    private void download() {
        if (model == ModelState.READY || model == ModelState.DOWNLOADING) { emit(null); return; }
        revision++;
        model = ModelState.DOWNLOADING;
        pct = 0;
        emit(null);
        AlarmVoiceEngines.downloadModel(app, progress -> main.post(() -> {
            if (destroyed || model != ModelState.DOWNLOADING) return;
            pct = Math.max(0, Math.min(100, progress));
            emit(null);
        }), result -> main.post(() -> {
            if (destroyed) return;
            model = result;
            if (result == ModelState.READY) refresh();
            else emit("failed");
        }));
    }

    private void refresh() {
        if (destroyed) return;
        int request = ++revision;
        WORK.execute(() -> {
            try {
                ModelState state = AlarmVoiceEngines.modelState(app);
                VoiceprintStore store = new VoiceprintStore(app);
                Status status = store.status(state == ModelState.READY ? SherpaVoiceEngine.MODEL_ID : null);
                main.post(() -> {
                    if (request != revision) return;
                    model = state;
                    stored = status;
                    emit(null);
                });
            } catch (Exception | LinkageError ignored) {
                main.post(() -> { if (request == revision) emit("failed"); });
            }
        });
    }

    private void emit(String error) {
        if (destroyed) return;
        try {
            String url = web.getUrl();
            if (!resumed || url == null || !MainWebViewFactory.isTrustedAppOrigin(Uri.parse(url))) return;
            JSONObject counts = new JSONObject();
            for (Command c : Command.values()) counts.put(c.name().toLowerCase(Locale.ROOT), enrollment.count(c));
            boolean supported = model != ModelState.UNSUPPORTED;
            JSONObject data = new JSONObject().put("v", 1).put("supported", supported)
                    .put("mic", permission()).put("model", supported ? model.name().toLowerCase(Locale.ROOT) : "missing")
                    .put("enrolled", stored == Status.ENROLLED).put("needsReenroll", stored == Status.NEEDS_REENROLL)
                    .put("phase", enrollment.phase()).put("counts", counts).put("error", error);
            if (model == ModelState.DOWNLOADING) data.put("modelPct", pct);
            web.evaluateJavascript("window.dispatchEvent(new CustomEvent('dayrhythm:voice-alarm',{detail:"
                    + data + "}));", null);
        } catch (Exception ignored) {}
    }

    public void onActivityResumed(Activity a) {
        if (a == host) { resumed = true; if (subscribed) refresh(); }
    }
    public void onActivityPaused(Activity a) {
        if (a == host) { resumed = false; cancel(); }
    }
    public void onActivityDestroyed(Activity a) {
        if (a != host) return;
        destroyed = true;
        cancel();
        host.getApplication().unregisterActivityLifecycleCallbacks(this);
    }
    public void onActivityCreated(Activity a, Bundle state) {}
    public void onActivityStarted(Activity a) {}
    public void onActivityStopped(Activity a) {}
    public void onActivitySaveInstanceState(Activity a, Bundle state) {}
}
