package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

/** A self-update restarts the process, so it waits while an alert is up or about to be. */
final class UpdateGate {
    static final long QUIET_MS = 10L * 60_000L;
    // The longest an alert may stay ringing. Older entries are leftovers and must not block updates.
    private static final long ACTIVE_MS = 30L * 60_000L;

    private UpdateGate() {}

    static boolean quiet(long now, long newestActiveMs, List<Long> upcoming) {
        if (newestActiveMs > 0 && now - newestActiveMs < ACTIVE_MS) return false;
        for (long at : upcoming) {
            if (at > now - StaleAlarmCleaner.DELIVERY_GRACE_MS && at <= now + QUIET_MS) return false;
        }
        return true;
    }

    static boolean quiet(Context context) {
        long newest = 0;
        for (ActiveAlertStore.Entry alert : ActiveAlertStore.all(context)) newest = Math.max(newest, alert.firedAtMs);
        List<Long> upcoming = new ArrayList<>();
        SharedPreferences alarms = context.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE);
        try {
            JSONArray batch = new JSONArray(alarms.getString(ReminderAlarmReceiver.KEY_CACHED_SCHEDULE, "[]"));
            for (int i = 0; i < batch.length(); i++) {
                JSONObject item = batch.optJSONObject(i);
                if (item != null) upcoming.add(item.optLong("triggerAtMs"));
            }
        } catch (JSONException ignored) {
        }
        for (Object raw : context.getSharedPreferences(SnoozeStore.PREFS, Context.MODE_PRIVATE).getAll().values()) {
            try {
                upcoming.add(new JSONObject(String.valueOf(raw)).optLong("at"));
            } catch (JSONException ignored) {
            }
        }
        upcoming.add(alarms.getLong(FocusAlarm.AT, 0L));
        return quiet(System.currentTimeMillis(), newest, upcoming);
    }
}
