package app.dayrhythm.mobile;

import android.app.AlarmManager;
import android.content.Context;
import android.content.SharedPreferences;

/** One phase deadline, independent of schedule batches. All calls hold the scheduler lock. */
final class FocusAlarm {
    static final int CODE = 49950;
    private static final String AT = "focus_deadline";
    private static final String TITLE = "focus_title";
    private static final String BODY = "focus_body";
    private static final String MINUTES = "focus_snooze";

    private FocusAlarm() {}

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE);
    }

    static void schedule(Context context, long at, String title, String body, int minutes) {
        if (context == null || at <= System.currentTimeMillis()) return;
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
        if (at <= System.currentTimeMillis()) clear(context);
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
        SnoozeStore.cancel(context, CODE);
        AlarmManager alarms = context.getSystemService(AlarmManager.class);
        if (alarms != null) StaleAlarmCleaner.cancelPending(context, alarms, CODE);
    }
}
