package app.dayrhythm.mobile;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Handler;
import android.os.Looper;

import org.json.JSONObject;

import java.util.HashMap;
import java.util.Map;

/**
 * Snooze persistence and unanswered-alert timers. A snooze lives under its own request code, so a schedule
 * refresh never cancels it; each alert has its own timer, so a second alert never drops the first one's repeat.
 */
final class SnoozeStore {
    private static final String PREFS = "dayrhythm_snoozes";
    private static final int CODE_BASE = 600_000;
    private static final Handler HANDLER = new Handler(Looper.getMainLooper());
    private static final Map<Integer, Runnable> TIMERS = new HashMap<>();

    private SnoozeStore() {
    }

    static int codeFor(int notifId) {
        return notifId >= CODE_BASE ? notifId : CODE_BASE + notifId;
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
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
                    .put("fusion", fusionJson)
                    .put("savedAt", System.currentTimeMillis());
            prefs(context).edit().putString(String.valueOf(code), o.toString()).apply();
        } catch (Exception ignored) {
        }
        ReminderAlarmReceiver.scheduleSingleExactAlarm(
                context, code, alarmId, kind, title, body, medId, doseTime, atMs, snoozeMin, fusionJson);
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

    /** Done / stopped on another device. A snooze there must not cancel the one here. */
    static synchronized void cancelMatching(
            Context context, String signalKey, String signalAlertId, String action, long signalTsMs
    ) {
        if (signalTsMs <= 0L || String.valueOf(action).contains("snooze")) return;
        for (Map.Entry<String, ?> e : prefs(context).getAll().entrySet()) {
            try {
                JSONObject o = new JSONObject(String.valueOf(e.getValue()));
                AlertIdentity identity = new AlertIdentity(
                        ReminderAlarmReceiver.fusionOccurrenceKey(o.optString("fusion")),
                        o.optString("alarmId"), o.optString("kind"), o.optString("med"));
                if (identity.matches(signalKey, signalAlertId, action, signalTsMs, o.optLong("savedAt"))) {
                    cancel(context, Integer.parseInt(e.getKey()));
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
                if (o.optLong("at") <= now) {
                    fired(context, code);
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
    static synchronized void arm(int notifId, long delayMs, Runnable task) {
        disarm(notifId);
        Runnable timer = () -> {
            synchronized (SnoozeStore.class) {
                TIMERS.remove(notifId);
            }
            task.run();
        };
        TIMERS.put(notifId, timer);
        HANDLER.postDelayed(timer, delayMs);
    }

    static synchronized void disarm(int notifId) {
        Runnable timer = TIMERS.remove(notifId);
        if (timer != null) HANDLER.removeCallbacks(timer);
    }

    static synchronized void disarmAll() {
        for (Runnable timer : TIMERS.values()) HANDLER.removeCallbacks(timer);
        TIMERS.clear();
    }
}
