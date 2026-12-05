package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;

import java.util.Calendar;

/** Decides whether a synced PC schedule may replace this phone's alarms; survives process death. */
final class PcScheduleGate {
    private static final String PREFS = "dayrhythm_pc_schedule_gate";
    private static final String KEY_APPLIED = "lastScheduledAlarmsUpdateMs";
    private static final String KEY_LOCAL = "lastLocalBatchMs";

    private PcScheduleGate() {
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Records that the phone's own page just sent a batch. */
    static void markLocalBatch(Context context) {
        prefs(context).edit().putLong(KEY_LOCAL, System.currentTimeMillis()).apply();
    }

    /**
     * True only for a document newer than the last applied one and the latest local batch, and written
     * today (device zone). An accepted timestamp is remembered, so call this once, right before applying.
     */
    static synchronized boolean accept(Context context, long updatedAtMs) {
        SharedPreferences p = prefs(context);
        if (updatedAtMs <= p.getLong(KEY_APPLIED, 0L)
                || updatedAtMs <= p.getLong(KEY_LOCAL, 0L)
                || updatedAtMs < startOfTodayMs()) {
            return false;
        }
        p.edit().putLong(KEY_APPLIED, updatedAtMs).apply();
        return true;
    }

    private static long startOfTodayMs() {
        Calendar day = Calendar.getInstance();
        day.set(Calendar.HOUR_OF_DAY, 0);
        day.set(Calendar.MINUTE, 0);
        day.set(Calendar.SECOND, 0);
        day.set(Calendar.MILLISECOND, 0);
        return day.getTimeInMillis();
    }
}
