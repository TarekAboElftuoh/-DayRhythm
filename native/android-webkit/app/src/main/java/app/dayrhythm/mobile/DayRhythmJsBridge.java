package app.dayrhythm.mobile;

import android.graphics.Color;
import android.os.Build;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import java.util.concurrent.ExecutorService;

/** The "DayRhythmNative" JS bridge object. Entrypoints only; the work lives in the helper classes. */
final class DayRhythmJsBridge {
    private final MainActivity activity;
    private final ExecutorService executor;
    private final AndroidPermissionsHelper permissions;
    private final VoiceAndWidgetHandler voice;
    private final BatteryTelemetry battery;
    private final HapticPlayer haptics;

    DayRhythmJsBridge(MainActivity activity, ExecutorService executor, AndroidPermissionsHelper permissions,
                      VoiceAndWidgetHandler voice, BatteryTelemetry battery) {
        this.activity = activity;
        this.executor = executor;
        this.permissions = permissions;
        this.voice = voice;
        this.battery = battery;
        this.haptics = new HapticPlayer(activity);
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

    /**
     * Unified web haptic: "tick" | "click" | "heavy". Runs on the UI thread.
     * 1) View haptics (WebView) with API 34 SEGMENT_FREQUENT_TICK / CONTEXT_CLICK / LONG_PRESS.
     * 2) If the view reports haptics disabled, a Vibrator predefined effect tagged USAGE_TOUCH
     *    so OxygenOS / OnePlus 12R still fires crisp ticks with touch vibration off.
     */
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
