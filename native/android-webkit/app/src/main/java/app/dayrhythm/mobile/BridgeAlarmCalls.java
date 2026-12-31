package app.dayrhythm.mobile;

import android.content.Context;

/** JSON payload parsing behind the bridge's alarm and live-status calls. Run on {@link AlarmWork}. */
final class BridgeAlarmCalls {
    private BridgeAlarmCalls() {
    }

    static void triggerFromJson(Context context, String payloadJson) {
        try {
            org.json.JSONObject o = new org.json.JSONObject(payloadJson != null ? payloadJson : "{}");
            ReminderAlarmReceiver.triggerImmediateNativeAlarm(
                    context,
                    o.optString("title", ""),
                    o.optString("body", ""),
                    o.optString("kind", "general"),
                    o.optBoolean("continuous", false),
                    o.optInt("snoozeMinutes", 5),
                    o.optString("alarmId", ""),
                    o.optString("medicationId", ""),
                    o.optString("doseTime24", ""),
                    ReminderAlarmReceiver.fusionJsonFrom(o)
            );
        } catch (Exception ignored) {
        }
    }

    static void snoozeFromJson(Context context, String json) {
        try {
            synchronized (ExactAlarmScheduler.class) { SnoozeStore.fromPage(context, json); }
        } catch (org.json.JSONException invalid) {
            android.util.Log.w("BridgeAlarmCalls", "Rejected snooze payload");
        }
    }

    static void cancelSnoozed(Context context, String ref) {
        synchronized (ExactAlarmScheduler.class) { SnoozeStore.cancelRef(context, ref); }
    }

    static void pushLiveStatusFromJson(Context context, String statusJson) {
        try {
            org.json.JSONObject obj = new org.json.JSONObject(statusJson);
            String emoji = obj.optString("emoji", "📅");
            String title = obj.optString("title", "");
            String statusLabel = obj.optString("statusLabel", "المهمة القادمة");
            String kind = obj.optString("kind", "general");
            long targetEpochMs = obj.optLong("targetEpochMs", 0L);
            boolean liveEnabled = obj.optBoolean("liveAlertsEnabled", true);
            int leadMin = obj.optInt("liveAlertsLeadMinutes", 10);
            boolean alwaysOn = obj.optBoolean("liveAlertsAlwaysOn", false);
            boolean showCharging = obj.optBoolean("liveAlertsShowCharging", true);
            boolean persistentNotif = obj.optBoolean("persistentCountdownNotif", true);
            String description = obj.optString("description", "");
            String clockLabel = obj.optString("clockLabel", "");
            String nextUpSummary = obj.optString("nextUpSummary", "");
            String hydrationProgress = obj.optString("hydrationProgress", "");
            String scheduleEmoji = obj.optString("scheduleEmoji", "");
            String scheduleTitle = obj.optString("scheduleTitle", "");
            String scheduleStatusLabel = obj.optString("scheduleStatusLabel", "");
            String scheduleDescription = obj.optString("scheduleDescription", "");
            String scheduleClockLabel = obj.optString("scheduleClockLabel", "");
            long scheduleTargetEpochMs = obj.optLong("scheduleTargetEpochMs", 0L);
            String scheduleNextUpSummary = obj.optString("scheduleNextUpSummary", "");
            if (obj.has("focusSession")) ExactAlarmScheduler.updateFocusSession(context, obj.opt("focusSession"));
            SyncServiceIntents.pushLiveStatus(
                    context,
                    emoji,
                    title,
                    statusLabel,
                    kind,
                    targetEpochMs,
                    liveEnabled,
                    leadMin,
                    alwaysOn,
                    showCharging,
                    persistentNotif,
                    description,
                    clockLabel,
                    nextUpSummary,
                    hydrationProgress,
                    scheduleEmoji,
                    scheduleTitle,
                    scheduleStatusLabel,
                    scheduleDescription,
                    scheduleClockLabel,
                    scheduleTargetEpochMs,
                    scheduleNextUpSummary
            );
        } catch (Exception ignored) {
        }
    }

    static void pushLegacyCapsule(Context context, String emoji, String title, String statusLabel) {
        SyncServiceIntents.pushLiveStatus(
                context,
                emoji,
                title,
                statusLabel,
                "general",
                0L,
                true,
                10,
                false,
                true,
                true,
                "",
                "",
                "",
                ""
        );
    }
}
