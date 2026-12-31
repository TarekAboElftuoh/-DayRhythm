package app.dayrhythm.mobile;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;

import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.function.Predicate;

/**
 * Doses that came due while nothing could ring them: phone off, app replaced, clock moved forward.
 * Its "missed" marks never stop a real ring; only "fired:" marks do.
 */
final class MissedDoses {
    static final long WINDOW_MS = 6L * 60 * 60_000L;
    private static final String NAMED = "missed:";
    private static final String LOCKED = "missedLocked:";
    private static final String CHANNEL = "dayrhythm_missed_dose_v1";

    record Due(String dose, String key, String id, String title, long at) {}

    private MissedDoses() {}

    /** Unanswered medication entries due in (now - 6h, now - grace]; a dose and its follow-up count once. */
    static List<Due> select(JSONArray items, long now, long graceMs, Predicate<Due> answered) {
        Map<String, Due> due = new LinkedHashMap<>();
        for (int i = 0; i < items.length(); i++) {
            JSONObject item = items.optJSONObject(i);
            if (item == null || !"medication".equals(item.opt("kind"))) continue;
            long at = item.has("triggerAtMs") ? item.optLong("triggerAtMs") : item.optLong("at");
            if (at <= now - WINDOW_MS || at > now - graceMs) continue;
            String key = MedicationDose.key(item);
            String id = item.optString("id", "");
            String dose = base(key.isEmpty() ? id : key);
            if (dose.isEmpty()) continue;
            Due next = new Due(dose, key, id, item.optString("title", ""), at);
            if (!answered.test(next)) due.putIfAbsent(dose, next);
        }
        return new ArrayList<>(due.values());
    }

    private static String base(String key) {
        return key.replaceFirst("__followup$", "");
    }

    private static boolean delivered(SharedPreferences marks, Due due) {
        for (String slot : DirectBootAlarms.doseKeys(due.key(), due.id())) {
            if (marks.contains(slot)) return true;
        }
        return false;
    }

    /** Unlocked restore. Call under the scheduler lock, before the restore that drops past entries. */
    static void report(Context context, long graceMs) {
        try {
            long now = System.currentTimeMillis();
            JSONObject taken = MedicationDose.recent(context);
            SharedPreferences marks = NativeMedRuleStore.prefs(context);
            SharedPreferences alarms = context.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE);
            JSONArray cached = array(alarms.getString(ReminderAlarmReceiver.KEY_CACHED_SCHEDULE, "[]"));
            for (Due due : select(cached, now, graceMs, d -> taken.has(d.key()) || taken.has(d.dose())
                    || delivered(marks, d) || marks.contains(NAMED + d.dose()))) {
                post(context, due.dose(), due.title(), due.at());
                marks.edit().putLong(NAMED + due.dose(), now).commit();
            }
            snoozes(context, taken, now, graceMs);
        } catch (RuntimeException failure) {
            Log.w("MissedDoses", "Could not report missed doses", failure);
        }
    }

    // A snoozed dose already rang once, so only "taken" answers it. Removing the entry stops a second notice.
    private static void snoozes(Context context, JSONObject taken, long now, long graceMs) {
        SharedPreferences store = context.getSharedPreferences(SnoozeStore.PREFS, Context.MODE_PRIVATE);
        for (Map.Entry<String, ?> entry : store.getAll().entrySet()) {
            try {
                JSONObject alarm = new JSONObject(String.valueOf(entry.getValue()));
                long at = alarm.optLong("at");
                if (!"medication".equals(alarm.opt("kind")) || at > now - graceMs) continue;
                String key = QuickActionProcessor.fusionOccurrenceKey(alarm.optString("fusion"));
                if (at > now - WINDOW_MS && !taken.has(key) && !taken.has(base(key))) {
                    post(context, base(key.isEmpty() ? alarm.optString("alarmId") : key), alarm.optString("title"), at);
                }
                SnoozeStore.fired(context, Integer.parseInt(entry.getKey()));
            } catch (JSONException | NumberFormatException ignored) {
            }
        }
    }

    /** Before the first unlock: no names, device storage only. The named notice later replaces this one. */
    static void locked(Context device, JSONArray slots, long graceMs) {
        try {
            long now = System.currentTimeMillis();
            SharedPreferences marks = NativeMedRuleStore.prefs(device);
            for (Due due : select(slots, now, graceMs, d -> delivered(marks, d)
                    || marks.contains(NAMED + d.dose()) || marks.contains(LOCKED + d.dose()))) {
                post(device, due.dose(), "", due.at());
                marks.edit().putLong(LOCKED + due.dose(), now).commit();
            }
        } catch (RuntimeException failure) {
            Log.w("MissedDoses", "Could not report locked missed doses", failure);
        }
    }

    private static JSONArray array(String raw) {
        try {
            return new JSONArray(raw == null ? "[]" : raw);
        } catch (JSONException invalid) {
            return new JSONArray();
        }
    }

    static String clock(long at) {
        Calendar time = Calendar.getInstance();
        time.setTimeInMillis(at);
        int hour = time.get(Calendar.HOUR);
        return String.format(Locale.US, "%d:%02d %s", hour == 0 ? 12 : hour, time.get(Calendar.MINUTE),
                time.get(Calendar.AM_PM) == Calendar.AM ? "ص" : "م");
    }

    private static void post(Context context, String tag, String title, long at) {
        NotificationManager manager = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (manager == null) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(new NotificationChannel(CHANNEL, "أدوية فات موعدها",
                    NotificationManager.IMPORTANCE_HIGH));
        }
        String text = (title.isEmpty() ? "" : title + " · ") + "كان موعده " + clock(at) + " · تأكد هل أخذته";
        PendingIntent open = PendingIntent.getActivity(context, 0, new Intent(context, MainActivity.class),
                PendingIntent.FLAG_IMMUTABLE);
        manager.notify(tag, 1, new NotificationCompat.Builder(context, CHANNEL)
                .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
                .setContentTitle("موعد دواء لم يرنّ")
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setContentIntent(open)
                .setAutoCancel(true)
                .build());
    }
}
