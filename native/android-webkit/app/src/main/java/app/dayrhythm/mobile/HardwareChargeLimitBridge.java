package app.dayrhythm.mobile;

import android.app.Activity;
import android.content.ComponentName;
import android.content.Intent;
import android.content.ServiceConnection;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.RemoteException;
import android.webkit.WebView;

import androidx.webkit.JavaScriptReplyProxy;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import org.json.JSONObject;

import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

import rikka.shizuku.Shizuku;

final class HardwareChargeLimitBridge implements AutoCloseable {
    private static final int REQUEST_PERMISSION = 9903;
    private static final String MANAGER = "moe.shizuku.privileged.api";
    private static final int BIND_TIMEOUT_MS = 8000;

    private enum Status {
        applied, shizuku_not_running, shizuku_permission_required, failed
    }

    private record Request(int percent, boolean apply, JavaScriptReplyProxy reply) {}

    private final Activity activity;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService worker = Executors.newSingleThreadExecutor();
    private final Shizuku.UserServiceArgs serviceArgs;
    private IHardwareChargeLimit service;
    private Request latest;
    private Request pending;
    private Request active;
    private boolean binding;
    private boolean permissionPrompt;
    private boolean closed;

    static HardwareChargeLimitBridge register(Activity activity, WebView webView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return null;
        HardwareChargeLimitBridge bridge = new HardwareChargeLimitBridge(activity);
        WebViewCompat.addWebMessageListener(webView, "DayRhythmChargeLimit",
                Collections.singleton("https://" + MainActivity.APP_HOST),
                (view, message, origin, mainFrame, reply) -> {
                    if (mainFrame) bridge.onMessage(message.getData(), reply);
                });
        return bridge;
    }

    private HardwareChargeLimitBridge(Activity activity) {
        this.activity = activity;
        serviceArgs = new Shizuku.UserServiceArgs(new ComponentName(activity, HardwareChargeLimitService.class))
                .daemon(false).processNameSuffix("charge_limit").version(BuildConfig.VERSION_CODE);
        Shizuku.addRequestPermissionResultListener(permissionResult, main);
        Shizuku.addBinderReceivedListener(binderReceived, main);
        Shizuku.addBinderDeadListener(binderDead, main);
    }

    private void onMessage(String data, JavaScriptReplyProxy reply) {
        if (closed || data == null || !data.matches("(apply|status|enable):[0-9]{2,3}")) return;
        int percent = Integer.parseInt(data.substring(data.indexOf(':') + 1));
        boolean enable = data.startsWith("enable:");
        boolean apply = enable || data.startsWith("apply:");
        if (!apply && ((pending != null && pending.apply() && pending.percent() == percent)
                || (active != null && active == latest && active.apply() && active.percent() == percent))) return;
        latest = new Request(percent, apply, reply);
        pending = null;
        try {
            if (!HardwareChargeLimitService.isSupportedPercent(percent) || Build.VERSION.SDK_INT < 36
                    || !("OnePlus".equalsIgnoreCase(Build.BRAND) || "OnePlus".equalsIgnoreCase(Build.MANUFACTURER))) {
                respond(latest, Status.failed, "Unsupported OxygenOS version or charging percentage");
                return;
            }
            if (!Shizuku.pingBinder()) {
                respond(latest, Status.shizuku_not_running, "Shizuku Binder is unavailable");
                if (enable) openShizuku();
                return;
            }
            if (Shizuku.getVersion() < 13 || Shizuku.getUid() != HardwareChargeLimitService.SHELL_UID) {
                respond(latest, Status.failed, "Start Shizuku v13 or newer using wireless debugging (shell UID 2000)");
                return;
            }
            if (Shizuku.checkSelfPermission() != PackageManager.PERMISSION_GRANTED) {
                respond(latest, Status.shizuku_permission_required, "DayRhythm needs Shizuku authorization");
                if (enable && !permissionPrompt) {
                    if (Shizuku.shouldShowRequestPermissionRationale()) {
                        openShizuku();
                    } else {
                        Shizuku.requestPermission(REQUEST_PERMISSION);
                        permissionPrompt = true;
                    }
                }
                return;
            }
            pending = latest;
            drain();
        } catch (RuntimeException e) {
            pending = null;
            permissionPrompt = false;
            respond(latest, Status.failed, e.toString());
        }
    }

    private final Shizuku.OnRequestPermissionResultListener permissionResult = (code, grant) -> {
        if (code != REQUEST_PERMISSION || !permissionPrompt || closed || latest == null) return;
        permissionPrompt = false;
        if (grant == PackageManager.PERMISSION_GRANTED) {
            onMessage("apply:" + latest.percent(), latest.reply());
        } else {
            respond(latest, Status.shizuku_permission_required, "Shizuku authorization was denied");
        }
    };

    private final Shizuku.OnBinderReceivedListener binderReceived = () -> {
        if (latest != null) onMessage("status:" + latest.percent(), latest.reply());
    };

    private final Shizuku.OnBinderDeadListener binderDead = () -> {
        if (closed) return;
        main.removeCallbacks(this.bindTimeout);
        binding = false;
        permissionPrompt = false;
        pending = null;
        service = null;
        if (latest != null) {
            latest = new Request(latest.percent(), false, latest.reply());
            respond(latest, Status.shizuku_not_running, "Shizuku Binder disconnected");
        }
    };

    private final ServiceConnection connection = new ServiceConnection() {
        @Override
        public void onServiceConnected(ComponentName name, IBinder binder) {
            if (closed || !binding) return;
            main.removeCallbacks(bindTimeout);
            binding = false;
            service = IHardwareChargeLimit.Stub.asInterface(binder);
            drain();
        }

        @Override
        public void onServiceDisconnected(ComponentName name) {
            service = null;
        }
    };

    private final Runnable bindTimeout = () -> {
        binding = false;
        failPending("Shizuku UserService did not connect");
        unbind(false);
    };

    private void drain() {
        if (closed || pending == null || active != null) return;
        if (service == null || !service.asBinder().isBinderAlive()) {
            if (!binding) {
                binding = true;
                main.postDelayed(bindTimeout, BIND_TIMEOUT_MS);
                try {
                    Shizuku.bindUserService(serviceArgs, connection);
                } catch (RuntimeException e) {
                    binding = false;
                    main.removeCallbacks(bindTimeout);
                    failPending(e.toString());
                }
            }
            return;
        }
        Request request = pending;
        IHardwareChargeLimit remote = service;
        active = request;
        pending = null;
        worker.execute(() -> {
            String reason = perform(remote, request);
            main.post(() -> {
                active = null;
                if (request == latest) respond(request, reason == null ? Status.applied : Status.failed, reason);
                drain();
            });
        });
    }

    private static String perform(IHardwareChargeLimit remote, Request request) {
        try {
            Bundle result = request.apply() ? remote.applyLimit(request.percent()) : remote.readLimit();
            String reason = result.getString("reason");
            if (reason != null) return reason;
            boolean enabled = result.getBoolean("enabled");
            int percent = result.getInt("percent", -1);
            return enabled && percent == request.percent() ? null
                    : "OxygenOS returned enabled=" + enabled + ", percent=" + percent + ", expected=" + request.percent();
        } catch (RemoteException | RuntimeException e) {
            return e.toString();
        }
    }

    private void failPending(String reason) {
        if (pending == null) return;
        respond(pending, Status.failed, reason);
        pending = null;
    }

    private void respond(Request request, Status status, String reason) {
        if (closed) return;
        String response = "{\"percent\":" + request.percent() + ",\"status\":" + JSONObject.quote(status.name())
                + (reason == null ? "" : ",\"reason\":" + JSONObject.quote(reason)) + "}";
        request.reply().postMessage(response);
    }

    private void openShizuku() {
        Intent launch = activity.getPackageManager().getLaunchIntentForPackage(MANAGER);
        activity.startActivity(launch != null ? launch
                : new Intent(Intent.ACTION_VIEW, Uri.parse("https://shizuku.rikka.app/download/")));
    }

    private void unbind(boolean remove) {
        try {
            Shizuku.unbindUserService(serviceArgs, connection, remove);
        } catch (RuntimeException ignored) {
            // A stopped Shizuku server has no active connection to remove.
        }
    }

    @Override
    public void close() {
        closed = true;
        main.removeCallbacks(bindTimeout);
        Shizuku.removeRequestPermissionResultListener(permissionResult);
        Shizuku.removeBinderReceivedListener(binderReceived);
        Shizuku.removeBinderDeadListener(binderDead);
        if (binding || service != null) unbind(true);
        worker.shutdownNow();
    }
}
