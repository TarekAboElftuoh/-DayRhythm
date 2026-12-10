package app.dayrhythm.mobile;

import static app.dayrhythm.mobile.ReminderAlarmReceiver.ACTION_FIRE_ALARM;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;
import java.util.function.Predicate;

/** Cancels scheduled fire alarms that no longer belong to the schedule. */
final class StaleAlarmCleaner {
    private static final long DELIVERY_GRACE_MS = 90_000L;

    private StaleAlarmCleaner() {
    }

    static Map<Integer, String> readSignatures(SharedPreferences prefs, String cachedJson) {
        Map<Integer, String> signatures = new HashMap<>();
        try {
            JSONObject saved = new JSONObject(prefs.getString("scheduled_sigs_map", "{}"));
            for (Iterator<String> keys = saved.keys(); keys.hasNext(); ) {
                String key = keys.next();
                try {
                    signatures.put(Integer.parseInt(key), saved.optString(key));
                } catch (NumberFormatException ignored) {
                }
            }
        } catch (JSONException ignored) {
        }
        String legacy = prefs.getString(ReminderAlarmReceiver.KEY_SCHEDULED_IDS, "");
        for (String token : legacy.split(",")) {
            try {
                signatures.putIfAbsent(Integer.parseInt(token.trim()), "");
            } catch (NumberFormatException ignored) {
            }
        }
        if (!signatures.containsValue("")) return signatures;

        // Older installs stored only request codes. Recover delivery times from their cached batch.
        try {
            JSONArray cached = new JSONArray(cachedJson);
            for (int i = 0; i < cached.length(); i++) {
                JSONObject item = cached.optJSONObject(i);
                if (item == null) continue;
                String id = item.optString("id", "alarm_" + i);
                int code = AlarmIds.baseCode(id);
                if ("".equals(signatures.get(code))) {
                    signatures.put(code, id + "|" + item.optLong("triggerAtMs") + "|" + item.optString("kind"));
                }
            }
        } catch (JSONException ignored) {
        }
        return signatures;
    }

    private static String slotKey(String alarmId) {
        if (alarmId == null || !alarmId.startsWith("habit_")) return "";
        int end = alarmId.lastIndexOf('_');
        if (end <= 17 || alarmId.charAt(16) != '_') return "";
        return alarmId.substring(0, end);
    }

    /** The web batch includes today's slots even after their alarms have become due. */
    static Predicate<String> staleHabits(JSONArray alarms, int maxItems, JSONObject slots, String date) {
        Map<String, String> upcoming = new HashMap<>();
        for (int i = 0; i < maxItems; i++) {
            JSONObject item = alarms.optJSONObject(i);
            if (item == null || !"habit".equals(item.optString("kind"))) continue;
            String id = item.optString("id");
            String key = slotKey(id);
            if (!key.isEmpty()) upcoming.put(key, id);
        }
        String dayPrefix = "habit_" + date + "_";
        return id -> {
            String key = slotKey(id);
            if (key.isEmpty()) return false;
            String replacement = upcoming.get(key);
            if (replacement != null) return !replacement.equals(id);
            return slots != null && key.startsWith(dayPrefix) && !id.equals(slots.optString(key));
        };
    }

    private static String alarmId(String signature) {
        int end = signature.indexOf('|');
        return end < 0 ? "" : signature.substring(0, end);
    }

    private static String alarmTiming(String signature) {
        int first = signature.indexOf('|');
        int second = signature.indexOf('|', first + 1);
        return second < 0 ? signature : signature.substring(0, second);
    }

    static void closeStaleHabits(Context context, Predicate<String> stale) {
        SnoozeStore.cancelStaleHabits(context, stale);
        for (ActiveAlertStore.Entry alert : ActiveAlertStore.all(context)) {
            if ("habit".equals(alert.identity.kind) && stale.test(alert.identity.alertId)) {
                ActiveAlertCloser.closeAlert(context, alert.notifId);
                QuickActionProcessor.notifyWebDismissed("", alert.identity.signalAlertId(), "reschedule");
            }
        }
    }

    static boolean isCurrentFire(Context context, int code, String id, long triggerAtMs) {
        if (SnoozeStore.isSnoozeCode(code)) return SnoozeStore.matchesPending(context, code, id, triggerAtMs);
        if (!AlarmIds.isBatchCode(code)) return true;
        if (id == null) return false;
        SharedPreferences prefs = context.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE);
        String cached = prefs.getString(ReminderAlarmReceiver.KEY_CACHED_SCHEDULE, "[]");
        String signature = readSignatures(prefs, cached).get(code);
        return signature != null && (triggerAtMs == 0L ? id.equals(alarmId(signature))
                : signature.startsWith(id + "|" + triggerAtMs + "|"));
    }

    /** Keep due request codes allocated even when the refreshed batch has already dropped their ids. */
    static JSONArray reserveDueAlarms(JSONArray alarms, int maxItems, Map<Integer, String> previous,
            Map<Integer, String> retained, long nowMs, Predicate<String> staleHabits) throws JSONException {
        JSONArray allocation = alarms;
        for (Map.Entry<Integer, String> entry : previous.entrySet()) {
            String[] fields = entry.getValue().split("\\|", 4);
            if (fields.length < 3 || staleHabits.test(fields[0])) continue;
            long at;
            try {
                at = Long.parseLong(fields[1]);
            } catch (NumberFormatException ignored) {
                continue;
            }
            if (at < nowMs - DELIVERY_GRACE_MS || at > nowMs + 1_000L) continue;
            if (allocation == alarms) {
                allocation = new JSONArray();
                for (int i = 0; i < maxItems; i++) allocation.put(alarms.get(i));
            }
            allocation.put(new JSONObject().put("id", fields[0]));
            retained.put(entry.getKey(), entry.getValue());
        }
        return allocation;
    }

    /** Cancels alarms dropped by the new schedule; true when anything changed. */
    static boolean cancelStale(Context context, AlarmManager am, Map<Integer, String> previous,
            Map<Integer, String> next, long nowMs, String zoneId) {
        boolean anyAlarmChanged = false;
        // Cancel only alarms removed from the new schedule (instead of wiping all 60 every time)
        for (Map.Entry<Integer, String> entry : previous.entrySet()) {
            int oldReqCode = entry.getKey();
            String nextSignature = next.get(oldReqCode);
            String oldSignature = entry.getValue();
            if (nextSignature == null || !alarmTiming(oldSignature).equals(alarmTiming(nextSignature))) {
                anyAlarmChanged = true;
                try {
                    cancelPending(context, am, oldReqCode);
                } catch (Exception ignored) {
                }
                if (nextSignature != null) closeSuperseded(context, oldReqCode, alarmId(oldSignature));
            }
        }

        // Explicitly cancel any stale water_* PendingIntents (e.g., slots 10..20 when switching to fasting mode)
        try {
            for (String waterId : AlarmIds.waterIds(nowMs, zoneId)) {
                int wReqCode = AlarmIds.baseCode(waterId);
                if (!next.containsKey(wReqCode) && cancelPending(context, am, wReqCode)) {
                    anyAlarmChanged = true;
                }
            }
        } catch (Exception ignored) {
        }
        return anyAlarmChanged;
    }

    private static void closeSuperseded(Context context, int code, String oldId) {
        SnoozeStore.cancel(context, code);
        for (ActiveAlertStore.Entry alert : ActiveAlertStore.all(context)) {
            if (oldId.equals(alert.identity.alertId)
                    && (alert.notifId == code || alert.notifId == SnoozeStore.codeFor(code))) {
                ActiveAlertCloser.closeAlert(context, alert.notifId);
                QuickActionProcessor.notifyWebDismissed("", alert.identity.signalAlertId(), "reschedule");
            }
        }
    }

    /** Cancels the fire PendingIntent for one request code; false when none was scheduled. */
    static boolean cancelPending(Context context, AlarmManager am, int requestCode) {
        Intent cancelIntent = new Intent(context, ReminderAlarmReceiver.class);
        cancelIntent.setAction(ACTION_FIRE_ALARM);
        PendingIntent pi = PendingIntent.getBroadcast(
                context,
                requestCode,
                cancelIntent,
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
        );
        if (pi == null) return false;
        am.cancel(pi);
        pi.cancel();
        return true;
    }
}
