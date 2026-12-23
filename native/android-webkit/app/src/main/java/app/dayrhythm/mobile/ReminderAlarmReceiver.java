package app.dayrhythm.mobile;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

import org.json.JSONObject;

/** Receives scheduled alarms and dispatches quick actions under the scheduler lock. */
public class ReminderAlarmReceiver extends BroadcastReceiver {
    public static final String CHANNEL_ID = "dayrhythm_fullscreen_alarms_v4";
    public static final String ACTION_FIRE_ALARM = "app.dayrhythm.mobile.ACTION_FIRE_ALARM";
    public static final String ACTION_MARK_DONE = "app.dayrhythm.mobile.ACTION_MARK_DONE";
    public static final String ACTION_SNOOZE = "app.dayrhythm.mobile.ACTION_SNOOZE";
    /** Notification swiped away / "stop" without marking anything done. */
    static final String ACTION_DISMISS_CHARGE = "app.dayrhythm.mobile.DISMISS_CHARGE";
    public static final String ACTION_DISMISS = "app.dayrhythm.mobile.ACTION_DISMISS";
    public static final String ACTION_PENDING_QUEUE_UPDATED = "app.dayrhythm.mobile.ACTION_PENDING_QUEUE_UPDATED";
    public static final String ACTION_SCREEN_SHIELD_STAGE = "app.dayrhythm.mobile.ACTION_SCREEN_SHIELD_STAGE";

    public static final String EXTRA_ALARM_ID = "alarm_id";
    public static final String EXTRA_NOTIF_ID = "notif_id";
    public static final String EXTRA_KIND = "kind";
    public static final String EXTRA_TITLE = "title";
    public static final String EXTRA_BODY = "body";
    public static final String EXTRA_MED_ID = "med_id";
    public static final String EXTRA_DOSE_TIME = "dose_time";
    public static final String EXTRA_SNOOZE_MIN = "snooze_min";
    public static final String EXTRA_LOCAL_ONLY = "local_only";
    public static final String EXTRA_WATER_OP_ID = "water_op_id";
    /** Optional JSON carried with an alarm: soundFamily, occurrenceKey, muted, sourceLabel, meetingUntilMs, habitId and COMPLETION_IDS. */
    public static final String EXTRA_FUSION = "fusion_json";
    static final String EXTRA_TRIGGER_AT_MS = "trigger_at_ms";

    public static final String PREFS_ALARMS = "dayrhythm_exact_alarms_prefs";
    public static final String KEY_SCHEDULED_IDS = "scheduled_request_codes";
    public static final String KEY_CACHED_SCHEDULE = "cached_schedule_json";
    public static final String KEY_RING_GAP_MS = "ring_gap_ms";

    /** Set when a primary alarm notification is posted; the Live Alert capsule stays out of its way. */
    public static volatile long lastPrimaryAlertPostedMs = 0L;

    @Override
    public void onReceive(Context context, Intent intent) {
        // A broadcast cannot prove the original title or that the alert rang.
        if (intent != null && "voice".equalsIgnoreCase(intent.getStringExtra("source"))) return;
        dispatch(context, intent, 0L);
    }

    /** In-process only. Pass the session-start snapshot after closing the mic. */
    static void dispatchVoice(Context context, Intent snapshot, long firedAtMs, boolean silentOrVibrateOnly) {
        if (snapshot == null || silentOrVibrateOnly || firedAtMs <= 0) return;
        Intent intent = new Intent(snapshot).putExtra("source", "voice");
        String action = intent.getAction();
        if (!ACTION_MARK_DONE.equals(action) && !ACTION_SNOOZE.equals(action) && !ACTION_DISMISS.equals(action)) return;
        dispatch(context, intent, firedAtMs);
    }

    private static void dispatch(Context context, Intent intent, long voiceFireTime) {
        long tap = System.currentTimeMillis();
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (action == null) return;
        if (!DirectBootAlarms.isUnlocked(context) || intent.getBooleanExtra(DirectBootAlarms.EXTRA_REPLAY, false)) {
            if (ACTION_FIRE_ALARM.equals(action)) {
                synchronized (ExactAlarmScheduler.class) {
                    DirectBootAlarms.fire(context, intent);
                }
            }
            return;
        }
        if (FocusNotification.ACTION.equals(action)) {
            ExactAlarmScheduler.onFocusAction(context, intent, tap);
            return;
        }
        if (ACTION_DISMISS_CHARGE.equals(action)) {
            dismissMatching(context, "", "charge", "native_dismiss", 0L);
            notifyWebDismissed("", "charge", "native_dismiss");
            CloudSignalClient.sendAlarmDismiss(context, "native_dismiss",
                    new AlertIdentity("", "charge", "charge", ""), null, null);
            return;
        }
        if (BatteryChargeMonitor.ACTION_CHARGE_LOOP_TICK.equals(action)) {
            SyncServiceIntents.startChargeTick(context, intent.getBooleanExtra(BatteryChargeMonitor.EXTRA_EXACT_TICK, false));
            return;
        }
        if (ACTION_SCREEN_SHIELD_STAGE.equals(action)) {
            ScreenShieldScheduler.onAlarmFired(context, intent);
            return;
        }

        int notifId = intent.getIntExtra(EXTRA_NOTIF_ID, 4001);
        String alarmId = intent.getStringExtra(EXTRA_ALARM_ID);
        String kind = intent.getStringExtra(EXTRA_KIND);
        String title = intent.getStringExtra(EXTRA_TITLE);
        String body = intent.getStringExtra(EXTRA_BODY);
        String medId = intent.getStringExtra(EXTRA_MED_ID);
        String doseTime = intent.getStringExtra(EXTRA_DOSE_TIME);
        String fusionJson = intent.getStringExtra(EXTRA_FUSION);
        if (fusionJson == null) fusionJson = "";
        int snoozeMin = ExactAlarmScheduler.sanitizeSnoozeMinutes(intent.getIntExtra(EXTRA_SNOOZE_MIN, 5));

        AlertIdentity identity = new AlertIdentity(QuickActionProcessor.fusionOccurrenceKey(fusionJson), alarmId, kind, medId);

        synchronized (ExactAlarmScheduler.class) {
            if (voiceFireTime > 0) {
                String command = ACTION_MARK_DONE.equals(action) ? "done" : ACTION_SNOOZE.equals(action) ? "snooze" : "dismiss";
                String family = QuickActionProcessor.soundFamilyFrom(fusionJson);
                boolean quiet = SilencePolicy.silences(context, kind, alarmId, fusionJson)
                        || SilencePolicy.vibrateOnly(context, family) || SilencePolicy.isBedtime(alarmId, identity.occurrenceKey)
                        || QuickActionProcessor.fusionMuted(SilencePolicy.nightFusion(context, kind, alarmId, fusionJson));
                if (!VoiceAlarmPolicy.isVoiceCommandAllowed(kind, title, quiet, command)
                        || VoiceAlarmPolicy.hasMedicationMarker(alarmId, identity.occurrenceKey, medId, doseTime, family)
                        || !intent.hasExtra(EXTRA_NOTIF_ID)
                        || !matchesVoiceAlert(context, notifId, identity, voiceFireTime)) return;
            }
            if (ACTION_DISMISS.equals(action)) {
                QuickActionProcessor.onDismiss(context, notifId, kind, identity);
            } else if (ACTION_SNOOZE.equals(action)) {
                if (ActiveAlertStore.matches(context, notifId, identity)) {
                    QuickActionProcessor.onSnooze(context, intent, notifId, alarmId, kind, title, body, medId, doseTime,
                            snoozeMin, fusionJson, identity);
                }
            } else if (ACTION_MARK_DONE.equals(action)) {
                if ("medication".equals(kind)) {
                    MedicationTakenActivity.handle(context, intent, tap);
                    return;
                }
                if (ActiveAlertStore.matches(context, notifId, identity)) {
                    QuickActionProcessor.onMarkDone(context, intent, notifId, alarmId, kind, medId, doseTime, fusionJson, identity);
                }
            } else if (ACTION_FIRE_ALARM.equals(action)) {
                // A broadcast already queued when the old PendingIntent was canceled can still arrive.
                long at = intent.getLongExtra(EXTRA_TRIGGER_AT_MS, 0L);
                if (notifId == FocusAlarm.CODE ? FocusAlarm.consume(context, at)
                        : StaleAlarmCleaner.isCurrentFire(context, notifId, alarmId, at)) {
                    AlarmFirePipeline.onFire(context, notifId, alarmId, kind, title, body, medId, doseTime,
                            snoozeMin, fusionJson, identity);
                }
            }
        }
    }

    private static boolean matchesVoiceAlert(Context context, int notifId, AlertIdentity id, long firedAtMs) {
        long age = System.currentTimeMillis() - firedAtMs;
        if (age < 0 || age >= 60_000L) return false;
        for (ActiveAlertStore.Entry entry : ActiveAlertStore.all(context)) {
            AlertIdentity live = entry.identity;
            if (entry.notifId == notifId) return entry.firedAtMs == firedAtMs && live.medicationId.isEmpty()
                    && live.kind.equals(id.kind) && live.alertId.equals(id.alertId) && live.occurrenceKey.equals(id.occurrenceKey);
        }
        return false;
    }
    static String fusionJsonFrom(JSONObject item) {
        return QuickActionProcessor.fusionJsonFrom(item);
    }
    static String fusionOccurrenceKey(String fusionJson) {
        return QuickActionProcessor.fusionOccurrenceKey(fusionJson);
    }
    static void notifyWebDismissed(String occurrenceKey, String alertId, String action) {
        QuickActionProcessor.notifyWebDismissed(occurrenceKey, alertId, action);
    }
    public static String consumePendingQuickActionsJson(Context context) {
        return QuickActionProcessor.consumePendingQuickActionsJson(context);
    }
    public static void ensureAlarmChannel(Context context) {
        AlarmNotifier.ensureAlarmChannel(context);
    }
    public static String findNextScheduledSummary(Context context, String excludeAlarmId) {
        return AlarmNotifier.findNextScheduledSummary(context, excludeAlarmId);
    }
    public static void saveRingPrefs(Context context, String kind, int repeats, float gapSec) {
        AlarmAudioEngine.saveRingPrefs(context, kind, repeats, gapSec);
    }
    public static void stopRinging() {
        AlarmAudioEngine.stopRinging();
    }
    public static void triggerImmediateNativeAlarm(
            Context context, String title, String body, String kind, boolean continuous, int snoozeMinutes
    ) {
        AlarmFirePipeline.triggerImmediateNativeAlarm(context, title, body, kind, continuous, snoozeMinutes);
    }
    public static void triggerImmediateNativeAlarm(
            Context context, String title, String body, String kind, boolean continuous, int snoozeMinutes,
            String alarmId, String medId, String doseTime, String fusionJson
    ) {
        AlarmFirePipeline.triggerImmediateNativeAlarm(context, title, body, kind, continuous, snoozeMinutes, alarmId, medId, doseTime, fusionJson);
    }
    static void triggerRemoteAlarm(
            Context context, String title, String body, String kind, int snoozeMinutes, String occurrenceKey,
            String alertId, String soundFamily, boolean muted, boolean testRing
    ) {
        AlarmFirePipeline.triggerRemoteAlarm(context, title, body, kind, snoozeMinutes, occurrenceKey, alertId, soundFamily, muted, testRing);
    }
    public static void rescheduleFromPrefs(Context context) {
        ExactAlarmScheduler.restore(context, false);
    }
    public static void scheduleBatchFromJson(Context context, String jsonArrayStr) {
        ExactAlarmScheduler.scheduleBatchFromJson(context, jsonArrayStr);
    }
    public static void scheduleFocusAlarm(
            Context context, long triggerAtMs, String title, String body, int snoozeMinutes
    ) {
        ExactAlarmScheduler.scheduleFocusAlarm(context, triggerAtMs, title, body, snoozeMinutes);
    }
    public static void cancelFocusAlarm(Context context) {
        ExactAlarmScheduler.cancelFocusAlarm(context);
    }
    public static void scheduleSingleExactAlarm(
            Context context, int requestCode, String alarmId, String kind, String title, String body,
            String medId, String doseTime, long triggerAtMs, int snoozeMinutes
    ) {
        ExactAlarmScheduler.scheduleSingleExactAlarm(context, requestCode, alarmId, kind, title, body, medId, doseTime, triggerAtMs, snoozeMinutes);
    }
    public static void scheduleSingleExactAlarm(
            Context context, int requestCode, String alarmId, String kind, String title, String body,
            String medId, String doseTime, long triggerAtMs, int snoozeMinutes, String fusionJson
    ) {
        ExactAlarmScheduler.scheduleSingleExactAlarm(context, requestCode, alarmId, kind, title, body, medId, doseTime, triggerAtMs, snoozeMinutes, fusionJson);
    }
    static void dismissMatching(
            Context context, String signalKey, String signalAlertId, String action, long signalTsMs
    ) {
        ActiveAlertCloser.dismissMatching(context, signalKey, signalAlertId, action, signalTsMs);
    }
    static void dismissFromPage(Context context, String ref) {
        ActiveAlertCloser.dismissFromPage(context, ref);
    }
    public static void cancelAllActiveAlarms(Context context) {
        ActiveAlertCloser.cancelAllActiveAlarms(context);
    }
}
