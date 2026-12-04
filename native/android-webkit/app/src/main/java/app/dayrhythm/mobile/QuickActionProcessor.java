package app.dayrhythm.mobile;

import static app.dayrhythm.mobile.ReminderAlarmReceiver.ACTION_PENDING_QUEUE_UPDATED;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_LOCAL_ONLY;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_WATER_OP_ID;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.PREFS_ALARMS;

import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

/** Dismiss / snooze / تم, the fusion payload they carry and the pending queue the page drains. */
final class QuickActionProcessor {
    private QuickActionProcessor() {
    }

    /** Web ids that native "تم" hands back through the pending queue. */
    private static final String[] COMPLETION_IDS = {"dayTaskId", "taskId", "taskListId", "blockId"};

    /** Copies the non-empty completion ids. */
    private static void copyCompletionIds(JSONObject from, JSONObject to) throws org.json.JSONException {
        for (String key : COMPLETION_IDS) {
            String value = from.optString(key, "");
            if (!value.isEmpty()) to.put(key, value);
        }
    }

    /**
     * Builds the fusion extra from an alarm JSON item. Carries the resolved soundFamily (one of the 15 dr_<family>
     * raw sounds) and the habitId so they survive snooze / auto-snooze. "" when the item has nothing to carry.
     */
    static String fusionJsonFrom(JSONObject item) {
        if (item == null) return "";
        String habitId = item.optString("habitId", "");
        String family = item.optString("soundFamily", "");
        String occKey = item.optString("occurrenceKey", "");
        boolean muted = item.optBoolean("muted", false);
        boolean meeting = item.has("meetingUntilMs");
        String source = item.optString("sourceLabel", "");
        boolean hasIds = false;
        for (String key : COMPLETION_IDS) hasIds |= !item.optString(key, "").isEmpty();
        if (habitId.isEmpty() && !muted && !meeting && family.isEmpty() && occKey.isEmpty() && source.isEmpty() && !hasIds) return "";
        try {
            JSONObject o = new JSONObject();
            o.put("soundFamily", family);
            o.put("occurrenceKey", occKey);
            if (muted) o.put("muted", true);
            if (!source.isEmpty()) o.put("sourceLabel", source);
            if (meeting) o.put("meetingUntilMs", item.optLong("meetingUntilMs", 0L));
            if (!habitId.isEmpty()) o.put("habitId", habitId);
            copyCompletionIds(item, o);
            return o.toString();
        } catch (Exception e) {
            return "";
        }
    }

    static String soundFamilyFrom(String fusionJson) {
        if (fusionJson == null || fusionJson.isEmpty()) return "";
        try {
            return new JSONObject(fusionJson).optString("soundFamily", "");
        } catch (Exception e) {
            return "";
        }
    }

    /** Exact web occurrenceKey carried inside the fusion blob so native "تم" never guesses it. "" when absent. */
    static String fusionOccurrenceKey(String fusionJson) {
        if (fusionJson == null || fusionJson.isEmpty()) return "";
        try {
            return new JSONObject(fusionJson).optString("occurrenceKey", "");
        } catch (Exception e) {
            return "";
        }
    }

    /** Silent / vibrate-only / prayer-silence rule carried with the alarm. */
    static boolean fusionMuted(String fusionJson) {
        if (fusionJson == null || fusionJson.isEmpty()) return false;
        try {
            return new JSONObject(fusionJson).optBoolean("muted", false);
        } catch (Exception e) {
            return false;
        }
    }

    static String fusionHabitId(String fusionJson) {
        if (fusionJson == null || fusionJson.isEmpty()) return "";
        try {
            return new JSONObject(fusionJson).optString("habitId", "");
        } catch (Exception e) {
            return "";
        }
    }

    public static String localDateKey() {
        return new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(new java.util.Date());
    }

    private static final String KEY_PENDING_ACTIONS = "pending_quick_actions_json";

    static void onDismiss(Context context, int notifId, String kind, AlertIdentity identity) {
        ActiveAlertCloser.closeAlert(context, notifId);
        SnoozeStore.cancel(context, notifId);
        // The charging capsule's button carries no alert of its own: close the charge alert by kind.
        if ("charge".equals(kind)) ActiveAlertCloser.dismissMatching(context, "", "charge", "native_dismiss", 0L);
        CloudSignalClient.noteDismissed(identity.ref());
        CloudSignalClient.sendAlarmDismiss(context, "native_dismiss", identity, null, null);
        notifyWebDismissed(identity.occurrenceKey, identity.signalAlertId(), "native_dismiss");
        DayRhythmSyncService.advanceScheduleIfExpired(context);
    }

    // Done / snooze reach the page once, through the pending-action queue: no second "close" event.
    static void onSnooze(Context context, Intent intent, int notifId, String alarmId, String kind, String title,
            String body, String medId, String doseTime, int snoozeMin, String fusionJson, AlertIdentity identity) {
        ActiveAlertCloser.closeAlert(context, notifId);
        CloudSignalClient.noteDismissed(identity.ref());
        if (!intent.getBooleanExtra(EXTRA_LOCAL_ONLY, false)) {
            CloudSignalClient.sendAlarmDismiss(context, "native_snooze", identity, null, null);
        }
        long snoozeAtMs = System.currentTimeMillis() + (long) snoozeMin * 60_000L;
        SnoozeStore.schedule(
                context,
                notifId,
                alarmId != null ? alarmId : ("snooze_" + notifId),
                kind != null ? kind : "general",
                title != null ? title : "تذكير مؤجّل · إيقاع اليوم",
                body != null ? body : ("مرّت " + snoozeMin + " دقائق — حان وقت التنفيذ"),
                medId != null ? medId : "",
                doseTime != null ? doseTime : "",
                snoozeAtMs,
                snoozeMin,
                fusionJson
        );
        enqueuePendingQuickAction(context, "snooze_dismiss", alarmId, medId, doseTime, null, "", fusionOccurrenceKey(fusionJson), "");
        broadcastPendingQueueUpdated(context);
    }

    static void onMarkDone(Context context, Intent intent, int notifId, String alarmId, String kind, String medId,
            String doseTime, String fusionJson, AlertIdentity identity) {
        ActiveAlertCloser.closeAlert(context, notifId);
        SnoozeStore.cancel(context, notifId);
        CloudSignalClient.noteDismissed(identity.ref());
        if ("water".equals(kind)) {
            String waterOpId = intent.getStringExtra(EXTRA_WATER_OP_ID);
            if (waterOpId == null || waterOpId.isEmpty()) {
                waterOpId = "w_nat_" + Long.toString(System.currentTimeMillis(), 36);
            }
            CloudSignalClient.sendAlarmDismiss(context, "water_confirmed", identity, localDateKey(), waterOpId);
            enqueuePendingQuickAction(context, kind, alarmId, medId, doseTime, waterOpId, fusionHabitId(fusionJson), fusionOccurrenceKey(fusionJson), fusionJson);
        } else {
            CloudSignalClient.sendAlarmDismiss(context, "native_done", identity, null, null);
            // Habit alarm: the queued action carries habitId so the web completes that habit.
            enqueuePendingQuickAction(context, kind, alarmId, medId, doseTime, null, fusionHabitId(fusionJson), fusionOccurrenceKey(fusionJson), fusionJson);
        }
        broadcastPendingQueueUpdated(context);
        DayRhythmSyncService.advanceScheduleIfExpired(context);
    }

    /** Tells the page to close only the card matching this key / id. */
    static void notifyWebDismissed(String occurrenceKey, String alertId, String action) {
        MainActivity activity = MainActivity.activeInstance;
        if (activity == null) return;
        try {
            JSONObject detail = new JSONObject()
                    .put("remote", true)
                    .put("occurrenceKey", occurrenceKey != null ? occurrenceKey : "")
                    .put("alertId", alertId != null ? alertId : "")
                    .put("action", action != null ? action : "");
            activity.evaluateJavascriptInWebView(
                    "window.dispatchEvent(new CustomEvent('dayrhythm:alert-dismissed', { detail: " + detail + " }));"
            );
        } catch (Exception ignored) {
        }
    }

    private static void broadcastPendingQueueUpdated(Context context) {
        Intent notifyIntent = new Intent(ACTION_PENDING_QUEUE_UPDATED);
        notifyIntent.setPackage(context.getPackageName());
        context.sendBroadcast(notifyIntent);
    }

    private static synchronized void enqueuePendingQuickAction(
            Context context,
            String kind,
            String alarmId,
            String medId,
            String doseTime,
            String waterOpId,
            String habitId,
            String occurrenceKey,
            String fusionJson
    ) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE);
            String existing = prefs.getString(KEY_PENDING_ACTIONS, "[]");
            JSONArray arr = new JSONArray(existing != null ? existing : "[]");
            JSONObject obj = new JSONObject();
            obj.put("kind", kind != null ? kind : "general");
            obj.put("alarmId", alarmId != null ? alarmId : "");
            obj.put("medicationId", medId != null ? medId : "");
            obj.put("doseTime24", doseTime != null ? doseTime : "");
            if (habitId != null && !habitId.isEmpty()) obj.put("habitId", habitId);
            if (occurrenceKey != null && !occurrenceKey.isEmpty()) obj.put("occurrenceKey", occurrenceKey);
            if (fusionJson != null && !fusionJson.isEmpty()) copyCompletionIds(new JSONObject(fusionJson), obj);
            obj.put("timestampMs", System.currentTimeMillis());
            if ("water".equals(kind)) {
                obj.put("waterOpId", waterOpId != null && !waterOpId.isEmpty() ? waterOpId : "w_nat_" + Long.toString(System.currentTimeMillis(), 36));
                obj.put("hydrationDateKey", localDateKey());
            }
            arr.put(obj);
            prefs.edit().putString(KEY_PENDING_ACTIONS, arr.toString()).apply();
        } catch (Exception ignored) {
        }
    }

    public static synchronized String consumePendingQuickActionsJson(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_PENDING_ACTIONS, "[]");
        if (raw != null && !raw.equals("[]")) {
            prefs.edit().putString(KEY_PENDING_ACTIONS, "[]").apply();
            return raw;
        }
        return "[]";
    }
}
