package app.dayrhythm.mobile;

import static app.dayrhythm.mobile.ReminderAlarmReceiver.ACTION_FIRE_ALARM;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_ALARM_ID;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_NOTIF_ID;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_KIND;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_TITLE;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_BODY;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_MED_ID;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_DOSE_TIME;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_SNOOZE_MIN;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_FUSION;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_TRIGGER_AT_MS;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;

/** Registers a stable fire intent, falling back to inexact delivery if exact alarms are denied. */
final class AlarmRegistration {
    private AlarmRegistration() {}
    static final String INEXACT = "scheduled_with_inexact_fallback";
    static boolean canExact(AlarmManager manager) {
        try { return Build.VERSION.SDK_INT < 31 || manager.canScheduleExactAlarms(); }
        catch (RuntimeException unavailable) { return false; }
    }
    static boolean needsRearm(boolean fallback, boolean canExact) {
        return fallback == canExact;
    }

    static void register(Context context, int requestCode, String alarmId, String kind, String title, String body,
            String medId, String doseTime, long triggerAtMs, int snoozeMinutes, String fusionJson) {
        register(context, requestCode, alarmId, kind, title, body, medId, doseTime, triggerAtMs, snoozeMinutes, fusionJson, false);
    }

    static void registerDirectBoot(Context context, int requestCode, String alarmId, String kind,
            long triggerAtMs, String fusionJson) {
        register(context, requestCode, alarmId, kind, "", "", "", "", triggerAtMs, 5, fusionJson, true);
    }

    private static void register(Context context, int requestCode, String alarmId, String kind, String title, String body,
            String medId, String doseTime, long triggerAtMs, int snoozeMinutes, String fusionJson, boolean directBoot) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        Intent fireIntent = new Intent(context, ReminderAlarmReceiver.class);
        fireIntent.setAction(ACTION_FIRE_ALARM);
        fireIntent.putExtra(EXTRA_NOTIF_ID, requestCode);
        fireIntent.putExtra(EXTRA_TRIGGER_AT_MS, triggerAtMs);
        fireIntent.putExtra(EXTRA_ALARM_ID, alarmId);
        fireIntent.putExtra(EXTRA_KIND, kind);
        fireIntent.putExtra(EXTRA_TITLE, title);
        fireIntent.putExtra(EXTRA_BODY, body);
        fireIntent.putExtra(EXTRA_MED_ID, medId);
        fireIntent.putExtra(EXTRA_DOSE_TIME, doseTime);
        fireIntent.putExtra(EXTRA_SNOOZE_MIN, ExactAlarmScheduler.sanitizeSnoozeMinutes(snoozeMinutes));
        fireIntent.putExtra(EXTRA_FUSION, fusionJson != null ? fusionJson : "");
        fireIntent.putExtra(DirectBootAlarms.EXTRA_REPLAY, directBoot);

        PendingIntent pi = PendingIntent.getBroadcast(
                context,
                requestCode,
                fireIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent showIntent = new Intent(context, MainActivity.class);
        showIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent showPi = PendingIntent.getActivity(
                context,
                requestCode + 300_000,
                showIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        if (canExact(am)) {
            try {
                // setAlarmClock() bypasses OnePlus OxygenOS Doze & background throttling reliably!
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(triggerAtMs, showPi), pi);
                return;
            } catch (SecurityException ignored) {
                // Exact alarm permission revoked (e.g. OxygenOS / Android 12-16); fall back safely.
            } catch (Throwable ignored) {
                // Fall back safely.
            }
        }
        context.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE)
                .edit().putBoolean(INEXACT, true).apply();
        try {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
        } catch (SecurityException ignored) {
        } catch (Throwable ignored) {
        }
    }
}
