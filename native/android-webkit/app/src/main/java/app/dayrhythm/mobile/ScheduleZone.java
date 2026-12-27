package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.DateTimeException;
import java.time.Instant;
import java.time.ZoneId;

/** Rebase cached wall times once. Prayer epochs remain web-owned, as do new prayer windows. */
final class ScheduleZone {
    static final String ZONE = "cached_schedule_zone";
    static final String RECALCULATE = "prayer_recalculation_pending";

    private ScheduleZone() {}

    static long move(long epoch, ZoneId from, ZoneId to) {
        return Instant.ofEpochMilli(epoch).atZone(from).withZoneSameLocal(to).toInstant().toEpochMilli();
    }

    static String restore(SharedPreferences prefs, String cached, boolean zoneChanged) {
        ZoneId current = ZoneId.systemDefault();
        String previous = prefs.getString(ZONE, "");
        if (!zoneChanged && (previous.isEmpty() || current.getId().equals(previous))) return cached;
        if (previous.isEmpty()) previous = prefs.getString("quick_action_zone", "");
        prefs.edit().putBoolean(RECALCULATE, true).remove("last_batch_raw").apply();
        if (cached == null || cached.isEmpty()) return cached;
        try {
            String raw = cached.trim();
            JSONObject wrapper = raw.startsWith("{") ? new JSONObject(raw) : null;
            JSONArray alarms = wrapper == null ? new JSONArray(raw) : wrapper.getJSONArray("alarms");
            if (previous.isEmpty() && wrapper != null) previous = wrapper.optString("timeZone");
            if (previous.isEmpty()) return alarms.toString();
            ZoneId from = ZoneId.of(previous);
            if (from.equals(current)) return alarms.toString();
            for (int i = 0; i < alarms.length(); i++) {
                JSONObject alarm = alarms.optJSONObject(i);
                if (alarm == null) continue;
                long at = alarm.optLong("triggerAtMs");
                String kind = alarm.optString("kind");
                if (at <= 0 || "prayer".equals(kind) || "fajr".equals(kind)
                        || "pomodoro".equals(kind) || "focus".equals(kind)
                        || "calendar".equals(kind) || "event".equals(kind)
                        || alarm.optString("id").startsWith("sunlight_")) continue;
                long moved = move(at, from, current);
                // Store past moves too, so the scheduler discards eastbound expirations.
                alarm.put("triggerAtMs", moved);
            }
            SilencePolicy.moveSleepWindows(prefs, from, current);
            return alarms.toString();
        } catch (JSONException | DateTimeException invalid) {
            return cached;
        }
    }

    static void notifyIfPending(Context context, WebView webView) {
        if (!context.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE)
                .getBoolean(RECALCULATE, false)) return;
        webView.evaluateJavascript("window.dispatchEvent(new Event('dayrhythm:timezone-changed'));"
                + "document.dispatchEvent(new Event('visibilitychange'));", null);
    }
}
