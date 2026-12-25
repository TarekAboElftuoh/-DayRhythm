package app.dayrhythm.mobile;

import android.webkit.JavascriptInterface;

import java.util.concurrent.ExecutorService;

/** The "DayRhythmNative" JS bridge object, reachable only through {@link NativeBridgeGate}. Entrypoints only. */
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
        this.haptics = new HapticPlayer(activity, activity::webView);
        this.location = new PreciseLocationHelper(activity.getApplicationContext(), executor);
    }
    @JavascriptInterface
    public void requestPreciseLocation() {
        location.requestPreciseLocation(
                json -> BridgeUiCalls.deliverToApp(activity, "__onNativeLocationResult", json));
    }
    @JavascriptInterface
    public void reverseGeocodeNative(double lat, double lng) {
        location.reverseGeocode(lat, lng,
                json -> BridgeUiCalls.deliverToApp(activity, "__onNativeGeocodeResult", json));
    }
    @JavascriptInterface
    public void setHighRefreshHint(boolean active) {
        activity.runOnUiThread(() -> applyHighRefreshHint(activity, active));
    }
    static void applyHighRefreshHint(MainActivity activity, boolean active) {
        BridgeUiCalls.applyHighRefreshHint(activity, active);
    }
    @JavascriptInterface
    public void setThemeChrome(boolean sun) {
        AlarmGlassTheme.saveSun(activity, sun);
        activity.runOnUiThread(() -> BridgeUiCalls.applyThemeChrome(activity, sun));
    }
    @JavascriptInterface
    public void checkForUpdates() {
        voice.checkForUpdates();
    }
    @JavascriptInterface
    public void triggerNativeAlarm(String title, String body, String kind, boolean continuous, int snoozeMinutes) {
        executor.execute(() -> ReminderAlarmReceiver.triggerImmediateNativeAlarm(
                activity, title, body, kind, continuous, snoozeMinutes));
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
    public boolean sqliteUpsert(String entityId, int entityKind, long lamportSeq, String clientId,
                                long timestampMs, boolean deleted, String payloadJson) {
        return LocalSqliteStore.getInstance(activity)
                .queueUpsert(entityId, entityKind, lamportSeq, clientId, timestampMs, deleted, payloadJson);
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
        if (!SilencePolicy.settingsOnly(alarmsJson)) PcScheduleGate.markLocalBatch(activity);
        executor.execute(() -> ReminderAlarmReceiver.scheduleBatchFromJson(activity, alarmsJson));
    }
    /** Repeating rules that let Android renew doses while the page stays closed. Send before the batch. */
    @JavascriptInterface
    public void syncMedicationRules(String rulesJson) {
        executor.execute(() -> { synchronized (ExactAlarmScheduler.class) { NativeMedRuleStore.save(activity, rulesJson); } });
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
        executor.execute(() -> ReminderAlarmReceiver.cancelAllActiveAlarms(activity));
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
        return BridgeUiCalls.ringerModeSnapshotJson(activity);
    }
    static void dispatchRingerModeToWebView(MainActivity activity) {
        BridgeUiCalls.dispatchRingerModeToWebView(activity);
    }
    @JavascriptInterface
    public void syncScreenShield(String json) {
        executor.execute(() -> ScreenShieldScheduler.sync(activity, json));
    }
    @JavascriptInterface
    public String getScreenShieldStatus() {
        return ScreenShieldController.buildStatusJson(activity);
    }
    @JavascriptInterface
    public void snoozeScreenShield(int minutes) {
        int safeMinutes = Math.max(1, Math.min(1440, minutes));
        executor.execute(() -> ScreenShieldScheduler.snooze(activity, safeMinutes));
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
    public void openExactAlarmSettings() { permissions.openExactAlarmSettings(); }
    @JavascriptInterface
    public void openBatteryOptimizationSettings() { permissions.openBatteryOptimizationSettings(); }
    @JavascriptInterface
    public void openFullScreenIntentSettings() { permissions.openFullScreenIntentSettings(); }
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

    @JavascriptInterface
    public void setVibrateSoundFamilies(String familiesJson) {
        SilencePolicy.setVibrateSoundFamilies(activity, familiesJson);
    }
    @JavascriptInterface
    public void setBackRootState(boolean atRoot) {
        activity.runOnUiThread(() -> activity.setBackRootState(atRoot));
    }
    @JavascriptInterface
    public void openWriteSettings() { permissions.openWriteSettings(); }
    @JavascriptInterface
    public void openOverlaySettings() { permissions.openOverlaySettings(); }
    @JavascriptInterface
    public void requestGoogleAccessToken(String id, String email) { GoogleSilentToken.request(activity, id, email); }

    // Home-screen widgets. Saved on the bridge thread so snapshots keep their push order.
    @JavascriptInterface
    public void syncWidgetSnapshot(String json) {
        WidgetStore.saveSnapshot(activity, json);
        WidgetBoundaryScheduler.refreshAndRearm(activity);
    }
    @JavascriptInterface
    public String consumePendingWidgetActions() {
        return WidgetStore.consumeJson(activity);
    }
    @JavascriptInterface
    public void ackWidgetAction(String actionId) {
        WidgetStore.ack(activity, actionId);
    }
    @JavascriptInterface
    public void requestPinWidget(String kind, String taskId) {
        activity.runOnUiThread(() -> WidgetPinHelper.requestPin(activity, kind, taskId));
    }
}
