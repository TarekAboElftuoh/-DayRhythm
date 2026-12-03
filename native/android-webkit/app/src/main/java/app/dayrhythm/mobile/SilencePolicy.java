package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Unified silence policy, evaluated when an alarm fires. Mirrors src/app/silencePolicy.ts: change both together.
 * Prayer silence: only the prayer call rings. Meeting full mute: prayer and wake-up ring.
 * Charge alarm: silenced by prayer silence, any meeting mode and sleep silence.
 */
final class SilencePolicy {
    private static final String KEY_QUIET_MODE = "silence_quiet_mode";
    private static final String KEY_QUIET_UNTIL = "silence_quiet_until_ts";
    private static final String KEY_SLEEP_WINDOWS = "sleep_silence_windows_json";

    private SilencePolicy() {
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE);
    }

    /** A batch without these fields (boot reschedule, PC cloud sync) keeps the stored state. */
    static void save(Context context, JSONObject batch) {
        PrayerSilence.save(context, batch);
        SharedPreferences.Editor editor = prefs(context).edit();
        JSONObject quiet = batch.optJSONObject("quiet");
        if (quiet != null) {
            editor.putString(KEY_QUIET_MODE, quiet.optString("mode", "normal"))
                    .putLong(KEY_QUIET_UNTIL, quiet.optLong("untilTs", 0L));
        }
        JSONArray sleep = batch.optJSONArray("sleepSilence");
        if (sleep != null) editor.putString(KEY_SLEEP_WINDOWS, sleep.toString());
        editor.apply();
    }

    /** True: post a silent notification only (no sound, vibration, full screen or auto-snooze). */
    static boolean silences(Context context, String kind, String alarmId, String fusionJson) {
        long now = System.currentTimeMillis();
        String id = alarmId != null ? alarmId : "";
        boolean charge = "charge".equals(kind);
        boolean wake = id.startsWith("wake_") || id.startsWith("suhoor_");
        // Sunset / red-sun cues use kind "prayer" but are not the adhan.
        boolean prayer = "prayer".equals(kind) && !id.startsWith("solar_")
                && !id.startsWith("redSun_") && !id.startsWith("maghrib_solar_");

        if (PrayerSilence.inWindows(prefs(context).getString(PrayerSilence.KEY_WINDOWS, "[]"), now)) return !prayer;

        String mode = prefs(context).getString(KEY_QUIET_MODE, "normal");
        long until = prefs(context).getLong(KEY_QUIET_UNTIL, 0L);
        boolean meeting = !"normal".equals(mode) && (until <= 0L || now <= until);
        if (charge) {
            return meeting || PrayerSilence.inWindows(prefs(context).getString(KEY_SLEEP_WINDOWS, "[]"), now);
        }
        boolean fullMute = (meeting && !"vibrate_only".equals(mode)) || alarmInFullMute(fusionJson, now);
        return fullMute && !prayer && !wake;
    }

    /** The alarm's own stamp covers a meeting set on another device while this app is closed. */
    private static boolean alarmInFullMute(String fusionJson, long now) {
        if (fusionJson == null || fusionJson.isEmpty()) return false;
        try {
            JSONObject o = new JSONObject(fusionJson);
            if (!o.has("meetingUntilMs")) return false;
            long until = o.optLong("meetingUntilMs", 0L);
            return until <= 0L || now <= until;
        } catch (Exception e) {
            return false;
        }
    }
}
