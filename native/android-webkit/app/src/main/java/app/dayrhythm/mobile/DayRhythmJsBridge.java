package app.dayrhythm.mobile;

import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONObject;

import java.util.concurrent.ExecutorService;

/** The "DayRhythmNative" JS bridge object. Entrypoints only; the work lives in the helper classes. */
final class DayRhythmJsBridge {
    private final MainActivity activity;
    private final ExecutorService executor;
    private final AndroidPermissionsHelper permissions;
    private final VoiceAndWidgetHandler voice;
    private final BatteryTelemetry battery;
    private final HapticPlayer haptics;
    private final PreciseLocationHelper location;

    DayRhythmJsBridge(MainActivity activity, ExecutorService executor, AndroidPermissionsHelper permissions,
                      VoiceAndWidgetHandler voice, BatteryTelemetry battery) {
        this.activity = activity;
        this.executor = executor;
        this.permissions = permissions;
        this.voice = voice;
        this.battery = battery;
        this.haptics = new HapticPlayer(activity);
        this.location = new PreciseLocationHelper(activity.getApplicationContext(), executor);
    }

    @JavascriptInterface
    public void requestPreciseLocation() {
        location.requestPreciseLocation(json -> deliverLocationResult("__onNativeLocationResult", json));
    }

    @JavascriptInterface
    public void reverseGeocodeNative(double lat, double lng) {
        location.reverseGeocode(lat, lng, json -> deliverLocationResult("__onNativeGeocodeResult", json));
    }

    private void deliverLocationResult(String callback, String json) {
        activity.runOnUiThread(() -> activity.evaluateJavascriptInWebView("if (window.location.origin === "
                + JSONObject.quote("https://" + MainActivity.APP_HOST)
                + " && typeof window." + callback + " === 'function') window." + callback
                + "(" + JSONObject.quote(json) + ");"));
    }

    @JavascriptInterface
    public void setHighRefreshHint(boolean active) {
        activity.runOnUiThread(() -> applyHighRefreshHint(activity, active));
    }

    static void applyHighRefreshHint(MainActivity activity, boolean active) {
        float rate = active && MainActivity.activeInstance == activity && MainActivity.isInForeground ? 120f : 0f;
        android.view.WindowManager.LayoutParams attributes = activity.getWindow().getAttributes();
        if (attributes.preferredRefreshRate != rate) {
            attributes.preferredRefreshRate = rate;
            activity.getWindow().setAttributes(attributes);
        }
    }

    @JavascriptInterface
    public void setThemeChrome(boolean sun) {
        activity.runOnUiThread(() -> {
            int c = sun ? Color.parseColor("#EEF1F4") : Color.BLACK;
            WebView webView = activity.webView();
            if (webView != null) {
                webView.setBackgroundColor(c);
                if (webView.getParent() instanceof View) ((View) webView.getParent()).setBackgroundColor(c);
            }
            activity.getWindow().setStatusBarColor(c);
            activity.getWindow().setNavigationBarColor(c);
            View dv = activity.getWindow().getDecorView();
            int f = dv.getSystemUiVisibility();
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                dv.setSystemUiVisibility(sun ? (f | View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR) : (f & ~View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR));
            }
        });
    }

    @JavascriptInterface
    public void checkForUpdates() {
        voice.checkForUpdates();
    }
    @JavascriptInterface
    public void triggerNativeAlarm(String title, String body, String kind, boolean continuous, int snoozeMinutes) {
        executor.execute(() -> ReminderAlarmReceiver.triggerImmediateNativeAlarm(
                activity,
                title,
                body,
                kind,
                continuous,
                snoozeMinutes
        ));
    }

    /** Full-payload alarm: alarmId, medicationId, doseTime24, occurrenceKey + fusion fields reach native "تم" intact. */
    @JavascriptInterface
    public void triggerNativeAlarmEx(String payloadJson) {
        executor.execute(() -> BridgeAlarmCalls.triggerFromJson(activity, payloadJson));
    }
    @JavascriptInterface
    public void setRingPrefs(String kind, int repeats, float gapSec) {
        ReminderAlarmReceiver.saveRingPrefs(activity, kind, repeats, gapSec);
    }
    @JavascriptInterface
    public void setCloudAuth(String authJson) {
        CloudSignalClient.saveAuth(activity, authJson);
    }

    @JavascriptInterface
    public boolean sqliteUpsert(
            String entityId,
            int entityKind,
            long lamportSeq,
            String clientId,
            long timestampMs,
            boolean deleted,
            String payloadJson
    ) {
        executor.execute(() -> LocalSqliteStore.getInstance(activity)
                .upsertEntity(entityId, entityKind, lamportSeq, clientId, timestampMs, deleted, payloadJson));
        return true;
    }

    @JavascriptInterface
    public String sqliteLoadAll() {
        return LocalSqliteStore.getInstance(activity).loadAllJson();
    }

    @JavascriptInterface
    public void startVoiceInput(String lang) {
        activity.runOnUiThread(() -> voice.launchVoiceRecognizer(lang));
    }

    @JavascriptInterface
    public void setChargeLimit(int limitPct, boolean enabled) {
        DayRhythmSyncService.saveChargeLimitSettings(activity, limitPct, enabled);
    }

    @JavascriptInterface
    public void stopNativeAlarmSound() {
        ReminderAlarmReceiver.stopRinging();
    }

    /** Runs composition and fallback haptics on the UI thread. */
    @JavascriptInterface
    public void triggerHaptic(String type) {
        activity.runOnUiThread(() -> haptics.playHaptic(type));
    }

    /** Legacy per-step tick, kept so an older web bundle inside an updated APK still works. */
    @JavascriptInterface
    public void hapticTick() {
        activity.runOnUiThread(() -> haptics.playHaptic("tick"));
    }

    @JavascriptInterface
    public void scheduleExactAlarms(String alarmsJson) {
        PcScheduleGate.markLocalBatch(activity);
        executor.execute(() -> ReminderAlarmReceiver.scheduleBatchFromJson(activity, alarmsJson));
    }

    @JavascriptInterface
    public void scheduleFocusAlarm(String triggerAtMs, String title, String body, int snoozeMinutes) {
        executor.execute(() -> {
            try {
                ReminderAlarmReceiver.scheduleFocusAlarm(
                        activity, Long.parseLong(triggerAtMs), title, body, snoozeMinutes);
            } catch (Exception ignored) {
            }
        });
    }

    @JavascriptInterface
    public void cancelFocusAlarm() {
        executor.execute(() -> ReminderAlarmReceiver.cancelFocusAlarm(activity));
    }

    /** Closes only the alert with this occurrenceKey (or alert id, for alerts without one). */
    @JavascriptInterface
    public void dismissAlertByKey(String ref) {
        if (ref == null || ref.isEmpty()) return;
        executor.execute(() -> ReminderAlarmReceiver.dismissFromPage(activity, ref));
    }

    @JavascriptInterface
    public void dismissActiveAlerts() {
        executor.execute(() -> {
            ReminderAlarmReceiver.cancelAllActiveAlarms(activity);
        });
    }

    /** Legacy name, kept so an older web bundle inside an updated APK still works. */
    @JavascriptInterface
    public void dismissAlarm() {
        dismissActiveAlerts();
    }

    @JavascriptInterface
    public void updateLiveStatus(String statusJson) {
        executor.execute(() -> BridgeAlarmCalls.pushLiveStatusFromJson(activity, statusJson));
    }

    @JavascriptInterface
    public void updateCapsule(String emoji, String title, String countdown, String statusLabel) {
        // Legacy 4-arg fallback mapped to persistent notification
        executor.execute(() -> BridgeAlarmCalls.pushLegacyCapsule(activity, emoji, title, statusLabel));
    }

    @JavascriptInterface
    public String getBatterySnapshotJson() {
        return battery.readStickySnapshotJson();
    }
    @JavascriptInterface
    public String getRingerModeSnapshotJson() {
        return buildRingerModeSnapshotJson(activity);
    }

    static void dispatchRingerModeToWebView(MainActivity activity) {
        WebView webView = activity.webView();
        if (webView == null) return;
        String json = buildRingerModeSnapshotJson(activity);
        if (json.isEmpty()) return;
        webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('dayrhythm:native-ringer-mode',{detail:" + json + "}));",
                null);
    }

    private static String buildRingerModeSnapshotJson(MainActivity activity) {
        String mode = SilencePolicy.readHardwareSliderMode(activity);
        return mode.isEmpty() ? "" : "{\"mode\":" + JSONObject.quote(mode) + ",\"source\":\"hardware_slider\"}";
    }

    @JavascriptInterface
    public String consumePendingNativeActions() {
        return ReminderAlarmReceiver.consumePendingQuickActionsJson(activity);
    }
    @JavascriptInterface
    public String getPermissionsStatusJson() {
        return PermissionStatusJson.build(activity);
    }
    @JavascriptInterface
    public void requestEssentialPermissions() {
        activity.runOnUiThread(() -> permissions.requestEssentialPermissions());
    }
    @JavascriptInterface
    public void openExactAlarmSettings() {
        permissions.openExactAlarmSettings();
    }
    @JavascriptInterface
    public void openBatteryOptimizationSettings() {
        permissions.openBatteryOptimizationSettings();
    }
    @JavascriptInterface
    public void openFullScreenIntentSettings() {
        permissions.openFullScreenIntentSettings();
    }
    @JavascriptInterface
    public void openDndSettings() {
        permissions.openDndSettings();
    }
    @JavascriptInterface
    public void openLiveAlertSettings() {
        permissions.openLiveAlertSettings();
    }
    @JavascriptInterface
    public void openAppSystemSettings() {
        permissions.openAppSystemSettings();
    }
}
