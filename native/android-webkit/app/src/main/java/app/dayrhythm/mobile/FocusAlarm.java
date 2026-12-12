package app.dayrhythm.mobile;

import android.app.AlarmManager;
import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONException;
import org.json.JSONObject;

/** One phase deadline, independent of schedule batches. Mutations hold the scheduler lock. */
final class FocusAlarm {
    static final int CODE = 49950;
    private static final String AT = "focus_deadline";
    private static final String SESSION = "focus_session";
    private static final String TITLE = "focus_title";
    private static final String BODY = "focus_body";
    private static final String MINUTES = "focus_snooze";

    private FocusAlarm() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE);
    }

    private static FocusSession read(SharedPreferences p, long now) {
        String raw = p.getString(SESSION, "");
        if (raw.isEmpty()) return null;
        try {
            return FocusSession.parse(new JSONObject(raw), now);
        } catch (JSONException invalid) {
            return null;
        }
    }

    static FocusSession active(Context context, long now) {
        SharedPreferences p = prefs(context);
        FocusSession s = read(p, now);
        // A legacy cancellation or a new phase can invalidate a still-visible action.
        return s != null && s.active(now) && s.end == p.getLong(AT, 0L) ? s : null;
    }

    /** A missing field belongs to a legacy push. Only explicit null clears a session. */
    static void accept(Context context, Object raw) throws JSONException {
        long now = System.currentTimeMillis();
        SharedPreferences p = prefs(context);
        FocusSession old = read(p, now);
        if (raw == JSONObject.NULL) {
            if (old == null) return;
            SharedPreferences.Editor edit = p.edit().remove(SESSION);
            boolean ownsAlarm = old.end == p.getLong(AT, 0L);
            if (ownsAlarm) edit.remove(AT).remove(TITLE).remove(BODY).remove(MINUTES);
            edit.apply();
            if (ownsAlarm) disarm(context);
            return;
        }
        if (!(raw instanceof JSONObject)) return;
        FocusSession next = FocusSession.parse((JSONObject) raw, now);
        if (next == null || ("running".equals(next.phase) && !next.active(now))) return;
        if (old != null) {
            if (next.updated < old.updated || next.started < old.started) return;
            if (old.id.equals(next.id)) {
                if ("finished".equals(old.phase) || next.updated == old.updated) return;
                if (old.revision().equals(next.revision()) && old.title.equals(next.title)
                        && old.elapsed / 60_000 == next.elapsed / 60_000) return;
            }
        }
        // A break or a newer alarm may already own the single focus slot.
        long at = p.getLong(AT, 0L);
        if (!next.active(now) && at != 0 && (old == null || old.end != at)) {
            p.edit().putString(SESSION, next.serialize()).apply();
            return;
        }
        SharedPreferences.Editor edit = p.edit();
        if ((old == null || !next.id.equals(old.id)) && at != next.end) {
            edit.putString(TITLE, next.title).remove(BODY).remove(MINUTES);
        }
        save(context, edit, next, now);
    }

    /** The deadline, local phase and (on a tap) pending action share one durable edit. */
    static boolean save(Context context, SharedPreferences.Editor edit, FocusSession next, long now)
            throws JSONException {
        SharedPreferences p = prefs(context);
        long previous = p.getLong(AT, 0L);
        long at = next.active(now) ? next.end : 0;
        edit.putString(SESSION, next.serialize());
        if (at > 0) {
            edit.putLong(AT, at);
            if (!p.contains(TITLE)) edit.putString(TITLE, next.title);
        } else {
            edit.remove(AT);
            if (!next.paused()) edit.remove(TITLE).remove(BODY).remove(MINUTES);
        }
        if (!edit.commit()) return false;
        if (at != previous) {
            if (at == 0) disarm(context);
            else {
                SnoozeStore.cancel(context, CODE);
                restore(context);
            }
        }
        return true;
    }

    static void schedule(Context context, long at, String title, String body, int minutes) {
        if (context == null || at <= System.currentTimeMillis() || at >= 253402300800000L) return;
        int snooze = ExactAlarmScheduler.sanitizeSnoozeMinutes(minutes);
        prefs(context).edit().putLong(AT, at).putString(TITLE, title).putString(BODY, body)
                .putInt(MINUTES, snooze).apply();
        SnoozeStore.cancel(context, CODE);
        arm(context, at, title, body, snooze);
    }

    private static void arm(Context context, long at, String title, String body, int snooze) {
        String fusion = "{\"occurrenceKey\":\"focus_pomodoro_" + at + "\"}";
        ExactAlarmScheduler.scheduleSingleExactAlarm(context, CODE, "focus_pomodoro", "pomodoro",
                title, body, "", "", at, snooze, fusion);
    }

    static void restore(Context context) {
        SharedPreferences p = prefs(context);
        if (!p.contains(AT)) return;
        long at = p.getLong(AT, 0L);
        if (at <= System.currentTimeMillis() || at >= 253402300800000L) clear(context);
        else arm(context, at, p.getString(TITLE, ""), p.getString(BODY, ""), p.getInt(MINUTES, 5));
    }

    static boolean consume(Context context, long at) {
        if (at <= 0 || at != prefs(context).getLong(AT, 0L)) return false;
        clear(context);
        return true;
    }

    private static void clear(Context context) {
        prefs(context).edit().remove(AT).remove(TITLE).remove(BODY).remove(MINUTES).apply();
    }

    static void cancel(Context context) {
        if (context == null) return;
        clear(context);
        disarm(context);
    }

    private static void disarm(Context context) {
        SnoozeStore.cancel(context, CODE);
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        if (alarms != null) StaleAlarmCleaner.cancelPending(context, alarms, CODE);
    }
}
