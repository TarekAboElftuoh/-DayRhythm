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
    private QuickActionProcessor() {}
    /** Web ids that native "تم" hands back through the pending queue. */
    private static final String[] COMPLETION_IDS = {"dayTaskId", "taskId", "taskListId", "blockId", SnoozeDeferral.MINUTES};

    /** Copies the non-empty completion ids. */
    private static void copyCompletionIds(JSONObject from, JSONObject to) throws org.json.JSONException {
        for (String key : COMPLETION_IDS) {
            String value = from.optString(key, "");
            if (!value.isEmpty()) to.put(key, value);
        }
    }

    /** Preserve occurrence, safety and sound fields across explicit and automatic snoozes. */
    static String fusionJsonFrom(JSONObject item) {
        if (item == null) return "";
        String habitId = item.optString("habitId", "");
        String family = item.optString("soundFamily", "");
        String occKey = "medication".equals(item.opt("kind")) ? MedicationDose.key(item) : item.optString("occurrenceKey", "");
        boolean muted = item.optBoolean("muted", false);
        boolean meeting = item.has("meetingUntilMs");
        String source = item.optString("sourceLabel", "");
        boolean hasIds = false;
        for (String key : COMPLETION_IDS) hasIds |= !item.optString(key, "").isEmpty();
        if (habitId.isEmpty() && !muted && !meeting && family.isEmpty() && occKey.isEmpty() && source.isEmpty() && !hasIds) return "";
        try {
            JSONObject o = new JSONObject().put("soundFamily", family).put("occurrenceKey", occKey);
            long safe = MedicationDose.epoch(item.opt(MedicationDose.SAFE));
            if (safe > 0) o.put(MedicationDose.SAFE, safe);
            if (muted) o.put("muted", true);
            if (!source.isEmpty()) o.put("sourceLabel", source);
            if (meeting) o.put("meetingUntilMs", item.optLong("meetingUntilMs", 0L));
            if (!habitId.isEmpty()) o.put("habitId", habitId);
            copyCompletionIds(item, o);
            return o.toString();
        } catch (Exception e) { return ""; }
    }

    private static JSONObject fusion(String json) {
        try { return json == null || json.isEmpty() ? new JSONObject() : new JSONObject(json); }
        catch (org.json.JSONException invalid) { return new JSONObject(); }
    }

    static String soundFamilyFrom(String json) { return fusion(json).optString("soundFamily", ""); }
    static String fusionOccurrenceKey(String json) { return fusion(json).optString("occurrenceKey", ""); }
    static boolean fusionMuted(String json) { return fusion(json).optBoolean("muted", false); }
    static String fusionHabitId(String json) { return fusion(json).optString("habitId", ""); }

    static void setActiveZone(Context context, String zone) {
        java.time.ZoneId.of(zone);
        context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE).edit().putString("quick_action_zone", zone).apply();
    }

    private static String waterDate(Context context, long atMs) {
        String zone = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE).getString("quick_action_zone", "");
        java.time.ZoneId tz = zone.isEmpty() ? java.time.ZoneId.systemDefault() : java.time.ZoneId.of(zone);
        return java.time.Instant.ofEpochMilli(atMs).atZone(tz).toLocalDate().toString();
    }

    static final String KEY_PENDING_ACTIONS = "pending_quick_actions_json";

    static synchronized void onFocus(Context context, Intent intent, long tap) {
        FocusSession current = FocusAlarm.active(context, tap);
        String action = intent.getStringExtra("action");
        FocusSession next = current == null ? null : current.apply(action, tap);
        if (next == null || !FocusNotification.identity(current, action).equals(intent.getData())) return;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE);
        try {
            JSONArray queue = new JSONArray(prefs.getString(KEY_PENDING_ACTIONS, "[]"));
            queue.put(new JSONObject().put("action", action).put("sessionId", current.id).put("timestampMs", tap)
                    .put("actionId", java.util.UUID.randomUUID().toString()));
            if (!FocusAlarm.save(context, prefs.edit().putString(KEY_PENDING_ACTIONS, queue.toString()), next, tap)) return;
            DayRhythmSyncService.refreshServiceNotification(context);
            broadcastPendingQueueUpdated(context);
        } catch (org.json.JSONException invalid) {
            android.util.Log.e("QuickActionProcessor", "Could not persist focus action");
        }
    }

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
        SnoozeStore.schedule(context, notifId, alarmId != null ? alarmId : ("snooze_" + notifId),
                kind != null ? kind : "general", title != null ? title : "تذكير مؤجّل · إيقاع اليوم",
                body != null ? body : ("مرّت " + snoozeMin + " دقائق — حان وقت التنفيذ"),
                medId != null ? medId : "", doseTime != null ? doseTime : "", snoozeAtMs, snoozeMin, fusionJson);
        enqueuePendingQuickAction(context, "snooze_dismiss", alarmId, medId, doseTime, null, fusionHabitId(fusionJson), fusionOccurrenceKey(fusionJson),
                SnoozeDeferral.payload(fusionJson, snoozeMin, intent.getBooleanExtra(EXTRA_LOCAL_ONLY, false)), System.currentTimeMillis(), null);
        broadcastPendingQueueUpdated(context);
    }

    static void onMarkDone(Context context, Intent intent, int notifId, String alarmId, String kind, String medId,
            String doseTime, String fusionJson, AlertIdentity identity) {
        long atMs = System.currentTimeMillis();
        if ("medication".equals(kind)) return; // Only the guarded recordDose path may log a dose.
        ActiveAlertCloser.closeAlert(context, notifId);
        SnoozeStore.cancel(context, notifId);
        CloudSignalClient.noteDismissed(identity.ref());
        boolean water = "water".equals(kind);
        String waterOpId = null;
        if (water) {
            String ref = identity != null ? identity.ref() : "";
            waterOpId = !ref.isEmpty() ? ("w_occ_" + ref) : intent.getStringExtra(EXTRA_WATER_OP_ID);
            if (waterOpId == null || waterOpId.isEmpty()) waterOpId = "w_nat_" + java.util.UUID.randomUUID();
        }
        String dateKey = water ? waterDate(context, atMs) : null;
        enqueuePendingQuickAction(context, kind, alarmId, medId, doseTime, waterOpId,
                fusionHabitId(fusionJson), fusionOccurrenceKey(fusionJson), fusionJson, atMs, dateKey);
        finishDone(context, identity, dateKey, waterOpId);
    }

    static boolean recordDose(Context context, AlertIdentity id, String dose, long tap) {
        if (!enqueuePendingQuickAction(context, id.kind, id.alertId, id.medicationId, dose,
                null, "", id.occurrenceKey, "", tap, null)) return false;
        MedicationDose.close(context, id.occurrenceKey);
        CloudSignalClient.noteDismissed(id.ref());
        finishDone(context, id, null, null);
        WidgetBoundaryScheduler.refreshAll(context);
        return true;
    }

    private static void finishDone(Context context, AlertIdentity id, String dateKey, String waterOpId) {
        CloudSignalClient.sendAlarmDismiss(context, waterOpId != null ? "water_confirmed" : "native_done", id, dateKey, waterOpId);
        broadcastPendingQueueUpdated(context);
        DayRhythmSyncService.advanceScheduleIfExpired(context);
    }

    /** Tells the page to close only the card matching this key / id. */
    static void notifyWebDismissed(String occurrenceKey, String alertId, String action) {
        MainActivity activity = MainActivity.activeInstance;
        if (activity == null) return;
        try {
            JSONObject detail = new JSONObject().put("remote", true)
                    .put("occurrenceKey", occurrenceKey != null ? occurrenceKey : "")
                    .put("alertId", alertId != null ? alertId : "")
                    .put("action", action != null ? action : "");
            activity.evaluateJavascriptInWebView(
                    "window.dispatchEvent(new CustomEvent('dayrhythm:alert-dismissed', { detail: " + detail + " }));");
        } catch (Exception ignored) {}
    }

    private static void broadcastPendingQueueUpdated(Context context) {
        context.sendBroadcast(new Intent(ACTION_PENDING_QUEUE_UPDATED).setPackage(context.getPackageName()));
    }

    private static synchronized boolean enqueuePendingQuickAction(Context context, String kind, String alarmId,
            String medId, String doseTime, String waterOpId, String habitId, String occurrenceKey,
            String fusionJson, long atMs, String dateKey) {
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE);
            String existing = prefs.getString(KEY_PENDING_ACTIONS, "[]");
            JSONArray arr = new JSONArray(existing != null ? existing : "[]");
            JSONObject obj = new JSONObject()
                    .put("kind", kind != null ? kind : "general")
                    .put("alarmId", alarmId != null ? alarmId : "")
                    .put("medicationId", medId != null ? medId : "")
                    .put("doseTime24", doseTime != null ? doseTime : "")
                    .put("actionId", java.util.UUID.randomUUID().toString())
                    .put("timestampMs", atMs);
            if (habitId != null && !habitId.isEmpty()) obj.put("habitId", habitId);
            if (occurrenceKey != null && !occurrenceKey.isEmpty()) obj.put("occurrenceKey", occurrenceKey);
            if (fusionJson != null && !fusionJson.isEmpty()) copyCompletionIds(new JSONObject(fusionJson), obj);
            if ("water".equals(kind)) {
                obj.put("waterOpId", waterOpId).put("hydrationDateKey", dateKey)
                        .put("zoneKnown", prefs.contains("quick_action_zone"));
            }
            SharedPreferences.Editor edit = prefs.edit();
            if ("medication".equals(kind)) {
                obj.put("tappedAtMs", atMs);
                MedicationDose.remember(context, edit, occurrenceKey, atMs, doseTime);
            }
            if (edit.putString(KEY_PENDING_ACTIONS, arr.put(obj).toString()).commit()) return true;
        } catch (Exception ignored) {}
        android.util.Log.e("QuickActionProcessor", "Could not persist notification action");
        return false;
    }

    public static synchronized String consumePendingQuickActionsJson(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE);
        String raw = prefs.getString(KEY_PENDING_ACTIONS, "[]");
        try {
            JSONArray queue = new JSONArray(raw);
            boolean migrated = false;
            for (int i = 0; i < queue.length(); i++) {
                JSONObject item = queue.getJSONObject(i);
                if (item.optString("actionId").isEmpty()) {
                    item.put("actionId", java.util.UUID.randomUUID().toString());
                    migrated = true;
                }
            }
            if (migrated && !prefs.edit().putString(KEY_PENDING_ACTIONS, queue.toString()).commit()) return "[]";
            return queue.toString();
        } catch (org.json.JSONException e) { return "[]"; }
    }

    static synchronized void acknowledge(Context context, String actionId) throws org.json.JSONException {
        if (actionId.isEmpty()) return;
        SharedPreferences prefs = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE);
        JSONArray queue = new JSONArray(prefs.getString(KEY_PENDING_ACTIONS, "[]"));
        for (int i = 0; i < queue.length(); i++) {
            if (actionId.equals(queue.getJSONObject(i).optString("actionId"))) {
                queue.remove(i);
                prefs.edit().putString(KEY_PENDING_ACTIONS, queue.toString()).commit();
                return;
            }
        }
    }
}
