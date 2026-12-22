package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.media.AudioManager;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Unified silence policy, evaluated when an alarm fires. Mirrors src/app/silencePolicy.ts: change both together.
 * Prayer silence: only the prayer call rings. Meeting full mute: prayer and wake-up ring.
 * Charge alarm: silenced by prayer silence, any meeting mode and sleep silence.
 * Sleep window: every other alert but prayer, wake-up and focus is vibrate-only, never dropped.
 * Bedtime alert: always vibrate-only, never silenced.
 */
final class SilencePolicy {
    private static final String KEY_QUIET_MODE = "silence_quiet_mode";
    private static final String KEY_QUIET_UNTIL = "silence_quiet_until_ts";
    private static final String KEY_ALERT_SLIDER_LINKED = "alert_slider_linked";
    private static final String KEY_SLEEP_WINDOWS = "sleep_silence_windows_json";

    /** `sleep_<date>`, `sleep_bed_…` or the web card's `sleep_alarm`; not the sleep wake-ups. */
    private static final java.util.regex.Pattern BEDTIME =
            java.util.regex.Pattern.compile("^sleep_(?:alarm$|bed_|\\d{4}-)");

    private SilencePolicy() {
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE);
    }

    static void moveSleepWindows(SharedPreferences prefs, java.time.ZoneId from, java.time.ZoneId to)
            throws org.json.JSONException {
        JSONArray windows = new JSONArray(prefs.getString(KEY_SLEEP_WINDOWS, "[]"));
        for (int i = 0; i < windows.length(); i++) {
            JSONObject w = windows.optJSONObject(i);
            if (w == null || !w.has("startMs") || !w.has("endMs")) continue;
            w.put("startMs", ScheduleZone.move(w.getLong("startMs"), from, to));
            w.put("endMs", ScheduleZone.move(w.getLong("endMs"), from, to));
        }
        prefs.edit().putString(KEY_SLEEP_WINDOWS, windows.toString()).apply();
    }

    /** Device-local state. Meeting reconciliation and prayer overrides use their own inputs. */
    static String readHardwareSliderMode(Context context) {
        AudioManager audio = (AudioManager) context.getSystemService(Context.AUDIO_SERVICE);
        if (audio == null) return "";
        switch (audio.getRingerMode()) {
            case AudioManager.RINGER_MODE_NORMAL:
                return "normal";
            case AudioManager.RINGER_MODE_VIBRATE:
                return "vibrate_only";
            case AudioManager.RINGER_MODE_SILENT:
                return "mute_audio";
            default:
                return "";
        }
    }

    private static final String KEY_FAMILIES = "vibrate_sound_families";

    static void setVibrateSoundFamilies(Context context, String familiesJson) {
        prefs(context).edit().putStringSet(KEY_FAMILIES, VibrateFamilies.parse(familiesJson)).apply();
    }

    /** Linked unless the user turned it off. Off means the slider is never read. */
    static boolean sliderLinked(Context context) {
        return prefs(context).getBoolean(KEY_ALERT_SLIDER_LINKED, true);
    }

    /** A settings-only message carries no schedule, so it must not count as a local batch. */
    static boolean settingsOnly(String json) {
        return json != null && json.trim().startsWith("{") && !json.contains("\"alarms\"");
    }

    static boolean vibrateOnly(Context context, String family) {
        SharedPreferences settings = prefs(context);
        if ("vibrate_only".equals(settings.getString(KEY_QUIET_MODE, "normal"))) {
            long until = settings.getLong(KEY_QUIET_UNTIL, 0L);
            if (until <= 0L || System.currentTimeMillis() <= until) return true;
        }
        return sliderLinked(context) && "vibrate_only".equals(readHardwareSliderMode(context))
                && !settings.getStringSet(KEY_FAMILIES, VibrateFamilies.DEFAULTS).contains(family);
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
        if (batch.opt("alertSliderLinked") instanceof Boolean) {
            editor.putBoolean(KEY_ALERT_SLIDER_LINKED, batch.optBoolean("alertSliderLinked"));
        }
        JSONArray sleep = batch.optJSONArray("sleepSilence");
        if (sleep != null) editor.putString(KEY_SLEEP_WINDOWS, sleep.toString());
        editor.apply();
    }

    /**
     * A synced batch (alarm array) carries no meeting state, only stamps. An unstamped alarm inside the stored
     * full mute means the sender ended that meeting, so forget it.
     */
    static void reconcile(Context context, JSONArray alarms) {
        String mode = prefs(context).getString(KEY_QUIET_MODE, "normal");
        if ("normal".equals(mode) || "vibrate_only".equals(mode)) return;
        long until = prefs(context).getLong(KEY_QUIET_UNTIL, 0L);
        long now = System.currentTimeMillis();
        for (int i = 0; i < alarms.length(); i++) {
            JSONObject a = alarms.optJSONObject(i);
            if (a == null || a.has("meetingUntilMs")) continue;
            long at = a.optLong("triggerAtMs", 0L);
            if (at > now && (until <= 0L || at <= until)) {
                prefs(context).edit().putString(KEY_QUIET_MODE, "normal").apply();
                return;
            }
        }
    }

    /** True: post a silent notification only (no sound, vibration, full screen or auto-snooze). */
    static boolean silences(Context context, String kind, String alarmId, String fusionJson) {
        long now = System.currentTimeMillis();
        String id = alarmId != null ? alarmId : "";
        String key = QuickActionProcessor.fusionOccurrenceKey(fusionJson);
        if (isBedtime(id, key)) return false;
        boolean wake = isWake(kind, id, key);
        boolean prayer = isPrayer(kind, id, key, fusionJson);
        SharedPreferences settings = prefs(context);
        if (PrayerSilence.inWindows(settings.getString(PrayerSilence.KEY_WINDOWS, "[]"), now)) return !prayer;
        // Returns before the meeting / slider checks: a sleep-hours dose must still vibrate.
        if (PrayerSilence.inWindows(settings.getString(KEY_SLEEP_WINDOWS, "[]"), now)) return "charge".equals(kind) || id.startsWith("charge_") || key.startsWith("charge_");

        String mode = settings.getString(KEY_QUIET_MODE, "normal");
        long until = settings.getLong(KEY_QUIET_UNTIL, 0L);
        boolean meeting = !"normal".equals(mode) && (until <= 0L || now <= until);
        String sliderMode = sliderLinked(context) ? readHardwareSliderMode(context) : "";
        boolean sliderMuted = "mute_audio".equals(sliderMode);
        if ("charge".equals(kind) && meeting) return true;
        boolean fullMute = sliderMuted || (meeting && !"vibrate_only".equals(mode)) || alarmInFullMute(fusionJson, now);
        return fullMute && !prayer && !wake;
    }

    static boolean isBedtime(String alarmId, String key) {
        return BEDTIME.matcher(String.valueOf(alarmId)).find() || BEDTIME.matcher(String.valueOf(key)).find();
    }

    // Kind and id only: a custom sound on a task must never grant it a sanctuary exemption.
    private static boolean isWake(String kind, String id, String key) {
        return "wake".equals(kind) || VibrateFamilies.isWakeId(id, key);
    }

    private static boolean isPrayer(String kind, String id, String key, String fusionJson) {
        return ("prayer".equals(kind) || "fajr".equals(kind))
                && !solar(id) && !solar(key) && !QuickActionProcessor.soundFamilyFrom(fusionJson)
                .matches("sunrise|noon_sun|sunset|sunlight_end");
    }

    /** The blob to ring with: inside a sleep window all but prayer, wake-up and focus is marked muted. */
    static String nightFusion(Context context, String kind, String alarmId, String fusionJson) {
        String windows = prefs(context).getString(KEY_SLEEP_WINDOWS, "[]");
        if (!PrayerSilence.inWindows(windows, System.currentTimeMillis())) return fusionJson;
        String id = alarmId != null ? alarmId : "";
        String key = QuickActionProcessor.fusionOccurrenceKey(fusionJson);
        if (isWake(kind, id, key) || isPrayer(kind, id, key, fusionJson) || "pomodoro".equals(kind)) return fusionJson;
        try {
            boolean empty = fusionJson == null || fusionJson.isEmpty();
            return new JSONObject(empty ? "{}" : fusionJson).put("muted", true).toString();
        } catch (org.json.JSONException e) {
            return "{\"muted\":true}";
        }
    }

    private static boolean solar(String id) {
        return id != null && (id.startsWith("solar_") || id.startsWith("redSun_")
                || id.startsWith("maghrib_solar_") || id.startsWith("sunlight_"));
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
