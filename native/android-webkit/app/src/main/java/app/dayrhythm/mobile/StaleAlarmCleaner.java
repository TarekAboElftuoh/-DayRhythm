package app.dayrhythm.mobile;

import static app.dayrhythm.mobile.ReminderAlarmReceiver.ACTION_FIRE_ALARM;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;

/** Cancels scheduled fire alarms that no longer belong to the schedule. */
final class StaleAlarmCleaner {
    private StaleAlarmCleaner() {
    }

    /** Cancels alarms dropped by the new schedule; true when anything changed. */
    static boolean cancelStale(Context context, AlarmManager am, java.util.Set<Integer> prevCodes,
            java.util.Set<Integer> nextCodes, long nowMs, String zoneId) {
        boolean anyAlarmChanged = false;
        // Cancel only alarms removed from the new schedule (instead of wiping all 60 every time)
        for (Integer oldReqCode : prevCodes) {
            if (!nextCodes.contains(oldReqCode)) {
                anyAlarmChanged = true;
                try {
                    cancelPending(context, am, oldReqCode);
                } catch (Exception ignored) {
                }
            }
        }

        // Explicitly cancel any stale water_* PendingIntents (e.g., slots 10..20 when switching to fasting mode)
        try {
            for (String waterId : AlarmIds.waterIds(nowMs, zoneId)) {
                int wReqCode = AlarmIds.baseCode(waterId);
                if (!nextCodes.contains(wReqCode) && cancelPending(context, am, wReqCode)) {
                    anyAlarmChanged = true;
                }
            }
        } catch (Exception ignored) {
        }
        return anyAlarmChanged;
    }

    /** Cancels the fire PendingIntent for one request code; false when none was scheduled. */
    static boolean cancelPending(Context context, AlarmManager am, int requestCode) {
        Intent cancelIntent = new Intent(context, ReminderAlarmReceiver.class);
        cancelIntent.setAction(ACTION_FIRE_ALARM);
        PendingIntent pi = PendingIntent.getBroadcast(
                context,
                requestCode,
                cancelIntent,
                PendingIntent.FLAG_NO_CREATE | PendingIntent.FLAG_IMMUTABLE
        );
        if (pi == null) return false;
        am.cancel(pi);
        pi.cancel();
        return true;
    }
}
