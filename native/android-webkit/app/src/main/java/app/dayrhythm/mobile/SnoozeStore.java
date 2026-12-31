package app.dayrhythm.mobile;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

import org.json.JSONObject;

import java.util.HashMap;
import java.util.Map;
import java.util.function.Predicate;

/**
 * Snooze persistence and unanswered-alert timers. A snooze lives under its own request code, so a schedule
 * refresh never cancels it; each alert has its own timer, so a second alert never drops the first one's repeat.
 */
final class SnoozeStore {
    static final String PREFS = "dayrhythm_snoozes";
    private static final int CODE_BASE = 600_000;
    static final String TIMEOUT = "app.dayrhythm.mobile.UNATTENDED";
    private static final Map<Integer, PendingIntent> TIMERS = new HashMap<>();

    private SnoozeStore() {
    }

    static int codeFor(int notifId) {
        return isSnoozeCode(notifId) ? notifId : CODE_BASE + notifId;
    }

    static boolean isSnoozeCode(int code) {
        return code >= CODE_BASE;
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    static synchronized boolean matchesPending(Context context, int code, String id, long triggerAtMs) {
        try {
            JSONObject alarm = new JSONObject(prefs(context).getString(String.valueOf(code), "{}"));
            return id != null && id.equals(alarm.optString("alarmId"))
                    && (triggerAtMs == 0L || triggerAtMs == alarm.optLong("at"));
        } catch (Exception ignored) {
            return false;
        }
    }

    static synchronized void schedule(
            Context context, int notifId, String alarmId, String kind, String title, String body,
            String medId, String doseTime, long atMs, int snoozeMin, String fusionJson
    ) {
        int code = codeFor(notifId);
        try {
            JSONObject o = new JSONObject()
                    .put("alarmId", alarmId)
                    .put("kind", kind)
                    .put("title", title)
                    .put("body", body)
                    .put("med", medId)
                    .put("dose", doseTime)
                    .put("at", atMs)
                    .put("min", snoozeMin)
                    .put("fusion", fusionJson);
            prefs(context).edit().putString(String.valueOf(code), o.toString()).apply();
        } catch (Exception ignored) {
        }
        ReminderAlarmReceiver.scheduleSingleExactAlarm(
                context, code, alarmId, kind, title, body, medId, doseTime, atMs, snoozeMin, fusionJson);
    }

    /** A snooze tapped on the in-app card: this timer keeps running when the page sleeps or closes. */
    static void fromPage(Context context, String json) throws org.json.JSONException {
        JSONObject item = new JSONObject(json);
        String fusion = QuickActionProcessor.fusionJsonFrom(item);
        String key = QuickActionProcessor.fusionOccurrenceKey(fusion);
        String kind = item.optString("kind", "general");
        if (key.isEmpty() || MedicationDose.taken(context, kind, key)) return;
        cancelRef(context, key);
        // Live codes never belong to a scheduled batch, so a refresh cannot cancel this repeat.
        int code = codeFor(AlarmIds.liveCode(context, key, kind, "", ""));
        while (prefs(context).contains(String.valueOf(code))) code++;
        int minutes = Math.max(1, Math.min(120, item.optInt("minutes", 5)));
        schedule(context, code, item.optString("alarmId", key), kind, item.optString("title"), item.optString("body"),
                item.optString("medicationId"), item.optString("doseTime24"),
                System.currentTimeMillis() + minutes * 60_000L, ExactAlarmScheduler.sanitizeSnoozeMinutes(minutes), fusion);
    }

    /** The page says this alert is answered: its occurrence key, or `date:medication:dose` for a dose. */
    static synchronized void cancelRef(Context context, String ref) {
        for (Map.Entry<String, ?> entry : prefs(context).getAll().entrySet()) {
            try {
                JSONObject alarm = new JSONObject(String.valueOf(entry.getValue()));
                String key = QuickActionProcessor.fusionOccurrenceKey(alarm.optString("fusion"));
                if (names(ref, key, alarm.optString("kind"), alarm.optString("dose"))) {
                    cancel(context, Integer.parseInt(entry.getKey()));
                }
            } catch (org.json.JSONException | NumberFormatException ignored) {}
        }
    }

    static boolean names(String ref, String key, String kind, String dose) {
        if (ref == null || ref.isEmpty() || key.isEmpty()) return false;
        return ref.equals(key) || ("medication".equals(kind) && MedicationDose.matchesUndo(ref, key, dose));
    }

    /** The alarm under this id is ringing now: nothing left to restore. */
    static synchronized void fired(Context context, int notifId) {
        prefs(context).edit().remove(String.valueOf(notifId)).apply();
    }

    /** Answered: drop the pending snooze of this alert, if any. */
    static synchronized void cancel(Context context, int notifId) {
        int code = codeFor(notifId);
        if (!prefs(context).contains(String.valueOf(code))) return;
        try {
            Intent i = new Intent(context, ReminderAlarmReceiver.class);
            i.setAction(ReminderAlarmReceiver.ACTION_FIRE_ALARM);
            PendingIntent pi = PendingIntent.getBroadcast(
                    context, code, i, PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (pi != null && am != null) {
                am.cancel(pi);
                pi.cancel();
            }
        } catch (Exception ignored) {
        }
        fired(context, code);
    }

    /**
     * Done / stopped on another device. Only a signal naming this alert's own key cancels (or water drunk):
     * the page sends broad "all" and medication-id sweeps right after a snooze here, which must not undo it.
     */
    static synchronized void cancelMatching(
            Context context, String signalKey, String signalAlertId, String action, long signalTsMs
    ) {
        String act = String.valueOf(action);
        if (signalTsMs <= 0L || act.contains("snooze")) return;
        for (Map.Entry<String, ?> e : prefs(context).getAll().entrySet()) {
            try {
                JSONObject o = new JSONObject(String.valueOf(e.getValue()));
                String key = ReminderAlarmReceiver.fusionOccurrenceKey(o.optString("fusion"));
                String ref = key.isEmpty() ? o.optString("alarmId") : key;
                boolean named = !ref.isEmpty() && (ref.equals(signalKey) || ref.equals(signalAlertId));
                boolean drank = "water_confirmed".equals(act) && "water".equals(o.optString("kind"));
                if (named || drank) cancel(context, Integer.parseInt(e.getKey()));
            } catch (Exception ignored) {
            }
        }
    }

    static synchronized void cancelDose(Context context, String key) {
        for (Map.Entry<String, ?> entry : prefs(context).getAll().entrySet()) {
            try {
                JSONObject item = new JSONObject(String.valueOf(entry.getValue()));
                if ("medication".equals(item.opt("kind"))
                        && key.equals(QuickActionProcessor.fusionOccurrenceKey(item.optString("fusion")))) {
                    cancel(context, Integer.parseInt(entry.getKey()));
                }
            } catch (org.json.JSONException | NumberFormatException ignored) {}
        }
    }

    static synchronized void cancelStaleSlots(Context context, Predicate<String> stale) {
        for (Map.Entry<String, ?> entry : prefs(context).getAll().entrySet()) {
            try {
                JSONObject alarm = new JSONObject(String.valueOf(entry.getValue()));
                if (stale.test(alarm.optString("alarmId"))) {
                    cancel(context, Integer.parseInt(entry.getKey()));
                }
            } catch (Exception ignored) {
            }
        }
    }

    /** AlarmManager forgets everything on reboot / update: re-arm the snoozes still ahead. */
    static synchronized void restore(Context context) {
        long now = System.currentTimeMillis();
        for (Map.Entry<String, ?> e : prefs(context).getAll().entrySet()) {
            try {
                JSONObject o = new JSONObject(String.valueOf(e.getValue()));
                int code = Integer.parseInt(e.getKey());
                if (o.optLong("at") <= now) { // one just due may still be on its way to ring
                    if (o.optLong("at") <= now - StaleAlarmCleaner.DELIVERY_GRACE_MS) fired(context, code);
                    continue;
                }
                ReminderAlarmReceiver.scheduleSingleExactAlarm(
                        context, code, o.optString("alarmId"), o.optString("kind"), o.optString("title"),
                        o.optString("body"), o.optString("med"), o.optString("dose"), o.optLong("at"),
                        o.optInt("min", 5), o.optString("fusion"));
            } catch (Exception ignored) {
            }
        }
    }

    /** One timer per alert; re-arming the same alert replaces it. */
    static boolean current(long expected, long active) {
        return expected > 0 && expected == active;
    }

    static synchronized void arm(Context context, int id, String alarmId, String kind, String title,
            String body, String medId, String doseTime, String fusion) {
        try { scheduleTimeout(context, id, alarmId, kind, title, body, medId, doseTime, fusion); }
        catch (RuntimeException failure) {
            // A scheduler failure must never abort the initial ring.
            android.util.Log.w("SnoozeStore", "Could not arm unattended repeat", failure);
        }
    }

    private static void scheduleTimeout(Context context, int id, String alarmId, String kind, String title,
            String body, String medId, String doseTime, String fusion) {
        disarm(id);
        Intent timeout = AlarmNotifier.baseActionIntent(context, TIMEOUT, id, alarmId, kind, medId, doseTime, fusion)
                .putExtra(ReminderAlarmReceiver.EXTRA_TITLE, title).putExtra(ReminderAlarmReceiver.EXTRA_BODY, body)
                .putExtra("firedAt", ActiveAlertStore.firedAtMs(context, id));
        PendingIntent pi = PendingIntent.getBroadcast(context, id, timeout,
                PendingIntent.FLAG_CANCEL_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        TIMERS.put(id, pi);
        AlarmManager manager = context.getSystemService(AlarmManager.class);
        long at = android.os.SystemClock.elapsedRealtime() + 60_000L;
        try {
            manager.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pi);
        } catch (SecurityException denied) {
            manager.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pi);
        }
    }

    static synchronized void disarm(int notifId) {
        PendingIntent timer = TIMERS.remove(notifId);
        if (timer != null) timer.cancel();
    }

    static synchronized void disarmAll() {
        for (PendingIntent timer : TIMERS.values()) timer.cancel();
        TIMERS.clear();
    }
}
