package app.dayrhythm.mobile;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Caches the web app's shield payload, applies the stage due now and arms the next boundaries. */
final class ScreenShieldScheduler {
    private static final String KEY_PAYLOAD = "payload_json";
    private static final String KEY_NATIVE_SNOOZE = "native_snooze_until";
    private static final String KEY_AWAKE_AT = "awake_at";
    // Overlaps AlarmIds' numeric span; the distinct intent action is what keeps the PendingIntents apart.
    private static final int FIRST_CODE = 9400;
    private static final int SNOOZE_CODE = 9409;
    private static final long DAY_MS = 86_400_000L;

    private ScreenShieldScheduler() {
    }

    static synchronized void sync(Context context, String payloadJson) {
        if (payloadJson == null) return;
        JSONObject next = parse(payloadJson);
        if (next == null) return;
        SharedPreferences prefs = prefs(context);
        JSONObject previous = parse(prefs.getString(KEY_PAYLOAD, null));
        SharedPreferences.Editor editor = prefs.edit().putString(KEY_PAYLOAD, payloadJson);
        // A native snooze survives routine re-syncs and yields once the web side changes its own snooze.
        if (previous != null
                && previous.optLong("snoozeUntilEpochMs") != next.optLong("snoozeUntilEpochMs")) {
            editor.remove(KEY_NATIVE_SNOOZE);
        }
        editor.apply();
        evaluate(context);
    }

    static synchronized void snooze(Context context, int minutes) {
        long until = minutes > 0
                ? System.currentTimeMillis() + Math.min(minutes, 1440) * 60_000L
                : 0L;
        prefs(context).edit().putLong(KEY_NATIVE_SNOOZE, until).apply();
        evaluate(context);
    }

    /** A ringing wake or Suhoor alarm ends tonight's shield, even on a cached night the app never re-sent. */
    static synchronized void onAlarmRang(Context context, String alarmId) {
        if (!isWakeAlarm(alarmId)) return;
        prefs(context).edit().putLong(KEY_AWAKE_AT, System.currentTimeMillis()).apply();
        evaluate(context);
    }

    static boolean isWakeAlarm(String alarmId) {
        return alarmId != null && (alarmId.startsWith("suhoor_")
                || alarmId.startsWith("wake_") && !alarmId.startsWith("wake_core_"));
    }

    /** An answered alarm silences its own night only: the next window starts after it. */
    static boolean inWindow(long now, long windowStart, long windowEnd, long awakeAt) {
        return now >= windowStart && now < windowEnd && awakeAt < windowStart;
    }

    static synchronized void rearmFromCache(Context context) {
        evaluate(context);
    }

    static synchronized void onAlarmFired(Context context, Intent intent) {
        evaluate(context);
    }

    private static void evaluate(Context context) {
        JSONObject payload = parse(prefs(context).getString(KEY_PAYLOAD, null));
        if (payload == null) return;
        JSONArray stages = payload.optJSONArray("stages");
        if (stages == null) stages = new JSONArray();
        long now = System.currentTimeMillis();
        rollForward(context, payload, stages, now);
        boolean enabled = payload.optBoolean("enabled", false);
        long snoozeUntil = Math.max(payload.optLong("snoozeUntilEpochMs"),
                prefs(context).getLong(KEY_NATIVE_SNOOZE, 0L));

        // Same window rule as the web engine: first evening stage up to the stage-0 (wake) start.
        long windowStart = Long.MAX_VALUE;
        long windowEnd = 0L;
        JSONObject current = null;
        for (int i = 0; i < stages.length(); i++) {
            JSONObject item = stages.optJSONObject(i);
            if (item == null) continue;
            long start = item.optLong("startEpochMs");
            if (item.optInt("stage") == 0) windowEnd = start;
            else windowStart = Math.min(windowStart, start);
            if (start <= now && (current == null || start >= current.optLong("startEpochMs"))) current = item;
        }
        boolean active = enabled && current != null && snoozeUntil <= now
                && inWindow(now, windowStart, windowEnd, prefs(context).getLong(KEY_AWAKE_AT, 0L));
        if (active) {
            ScreenShieldController.applyStage(context, current.optInt("stage"), current.optInt("kelvin", 6500),
                    current.optInt("brightnessPct", 100), current.optBoolean("grayscale"),
                    current.optBoolean("extraDim"));
        } else {
            ScreenShieldController.applyStage(context, 0, 6500, 100, false, false);
        }

        AlarmManager alarms = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (alarms == null) return;
        cancelAll(context, alarms);
        if (!enabled) return;
        for (int i = 0; i < stages.length() && FIRST_CODE + i < SNOOZE_CODE; i++) {
            JSONObject item = stages.optJSONObject(i);
            if (item == null) continue;
            long start = item.optLong("startEpochMs");
            if (start > now) schedule(context, alarms, FIRST_CODE + i, start);
        }
        if (snoozeUntil > now) schedule(context, alarms, SNOOZE_CODE, snoozeUntil);
    }

    /** Once wake has passed, moves the cached night ahead by whole days so it arms without an app open. */
    private static void rollForward(Context context, JSONObject payload, JSONArray stages, long now) {
        long wake = 0L;
        for (int i = 0; i < stages.length(); i++) {
            JSONObject item = stages.optJSONObject(i);
            if (item != null && item.optInt("stage") == 0) wake = item.optLong("startEpochMs");
        }
        if (wake <= 0L || now < wake) return;
        java.time.ZoneId zone = java.time.ZoneId.systemDefault();
        long days = daysToRoll(wake, now, zone);
        try {
            for (int i = 0; i < stages.length(); i++) {
                JSONObject item = stages.optJSONObject(i);
                if (item != null) item.put("startEpochMs", plusLocalDays(item.optLong("startEpochMs"), days, zone));
            }
        } catch (JSONException ignored) {
            return;
        }
        prefs(context).edit().putString(KEY_PAYLOAD, payload.toString()).apply();
    }

    /** Whole local days that put the wake time after {@code now}. */
    static long daysToRoll(long wake, long now, java.time.ZoneId zone) {
        long days = Math.max(1, (now - wake) / DAY_MS);
        while (plusLocalDays(wake, days, zone) <= now) days++;
        return days;
    }

    /** Same wall-clock time {@code days} later, so a daylight-saving change does not move the night. */
    static long plusLocalDays(long epochMs, long days, java.time.ZoneId zone) {
        return java.time.Instant.ofEpochMilli(epochMs).atZone(zone).plusDays(days).toInstant().toEpochMilli();
    }

    private static void cancelAll(Context context, AlarmManager alarms) {
        for (int code = FIRST_CODE; code <= SNOOZE_CODE; code++) {
            PendingIntent pending = PendingIntent.getBroadcast(context, code, stageIntent(context),
                    PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE);
            if (pending == null) continue;
            alarms.cancel(pending);
            pending.cancel();
        }
    }

    /** Not setAlarmClock: shield boundaries must not show up as the user's "next alarm". */
    private static void schedule(Context context, AlarmManager alarms, int code, long atMs) {
        PendingIntent pending = PendingIntent.getBroadcast(context, code, stageIntent(context),
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        try {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.S || alarms.canScheduleExactAlarms()) {
                alarms.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pending);
                return;
            }
        } catch (SecurityException ignored) {
            // Exact alarm permission revoked; fall through to the inexact alarm.
        }
        alarms.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, atMs, pending);
    }

    private static Intent stageIntent(Context context) {
        return new Intent(context, ReminderAlarmReceiver.class)
                .setAction(ReminderAlarmReceiver.ACTION_SCREEN_SHIELD_STAGE);
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(ScreenShieldController.PREFS, Context.MODE_PRIVATE);
    }

    private static JSONObject parse(String json) {
        if (json == null) return null;
        try {
            return new JSONObject(json);
        } catch (JSONException ignored) {
            return null;
        }
    }
}
