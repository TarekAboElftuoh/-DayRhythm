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
import java.util.Set;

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
        if (!signatures.isEmpty()) return signatures;

        String legacy = prefs.getString(ReminderAlarmReceiver.KEY_SCHEDULED_IDS, "");
        for (String token : legacy.split(",")) {
            try {
                signatures.put(Integer.parseInt(token.trim()), "");
            } catch (NumberFormatException ignored) {
            }
        }
        if (signatures.isEmpty()) return signatures;

        // Older installs stored only request codes. Recover delivery times from their cached batch.
        try {
            JSONArray cached = new JSONArray(cachedJson);
            for (int i = 0; i < cached.length(); i++) {
                JSONObject item = cached.optJSONObject(i);
                if (item == null) continue;
                String id = item.optString("id", "alarm_" + i);
                int code = AlarmIds.baseCode(id);
                if (signatures.containsKey(code)) {
                    signatures.put(code, id + "|" + item.optLong("triggerAtMs") + "|" + item.optString("kind"));
                }
            }
        } catch (JSONException ignored) {
        }
        return signatures;
    }

    /** Keep due request codes allocated even when the refreshed batch has already dropped their ids. */
    static JSONArray reserveDueAlarms(JSONArray alarms, int maxItems, Map<Integer, String> previous,
            Map<Integer, String> retained, long nowMs) throws JSONException {
        JSONArray allocation = alarms;
        for (Map.Entry<Integer, String> entry : previous.entrySet()) {
            String[] fields = entry.getValue().split("\\|", 4);
            if (fields.length < 3) continue;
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
    static boolean cancelStale(Context context, AlarmManager am, Set<Integer> prevCodes,
            Set<Integer> nextCodes, long nowMs, String zoneId) {
        boolean anyAlarmChanged = false;
        // Cancel only alarms removed from the new schedule (instead of wiping all 60 every time)
        for (Integer oldReqCode : prevCodes) {
            if (!nextCodes.contains(oldReqCode)) {
                anyAlarmChanged = true;
                try {
                    cancelPending(context, am, oldReqCode);
                } catch (Exception ignored) {
                }
            }
        }

        // Explicitly cancel any stale water_* PendingIntents (e.g., slots 10..20 when switching to fasting mode)
        try {
            for (String waterId : AlarmIds.waterIds(nowMs, zoneId)) {
                int wReqCode = AlarmIds.baseCode(waterId);
                if (!nextCodes.contains(wReqCode) && cancelPending(context, am, wReqCode)) {
                    anyAlarmChanged = true;
                }
            }
        } catch (Exception ignored) {
        }
        return anyAlarmChanged;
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
