package app.dayrhythm.mobile;

import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_NOTIF_ID;

import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;

/** Closes posted alerts: one, the matching ones, or all. */
final class ActiveAlertCloser {
    private ActiveAlertCloser() {
    }

    /** Closes the lock-screen card for one notification, or every card when notifId is -1. */
    private static void closeAlarmUi(Context context, int notifId) {
        try {
            Intent close = new Intent(AlarmActivity.ACTION_CLOSE_ALARM_UI);
            close.setPackage(context.getPackageName());
            close.putExtra(EXTRA_NOTIF_ID, notifId);
            context.sendBroadcast(close);
        } catch (Exception ignored) {
        }
    }

    /** Closes one alert; sound, auto-snooze and watcher stop only if that alert owns them. */
    static void closeAlert(Context context, int notifId) {
        AlarmVoiceHub.stop(notifId);
        synchronized (ExactAlarmScheduler.class) {
            SnoozeStore.disarm(notifId);
            if (AlarmAudioEngine.ringingNotifId == notifId) {
                AlarmAudioEngine.stopRinging();
                CloudSignalClient.stopWatching();
            }
            cancelNotification(context, notifId);
            ActiveAlertStore.remove(context, notifId);
            closeAlarmUi(context, notifId);
        }
    }

    /** Closes only the posted alerts this dismissal is about. */
    static void dismissMatching(Context context, String signalKey, String signalAlertId, String action, long signalTsMs) {
        if (context == null) return;
        synchronized (ExactAlarmScheduler.class) {
            SnoozeStore.cancelMatching(context, signalKey, signalAlertId, action, signalTsMs);
            boolean closed = false;
            for (ActiveAlertStore.Entry e : ActiveAlertStore.all(context)) {
                if (e.identity.matches(signalKey, signalAlertId, action, signalTsMs, e.firedAtMs)) {
                    closeAlert(context, e.notifId);
                    closed = true;
                }
            }
            if (closed) DayRhythmSyncService.advanceScheduleIfExpired(context);
        }
    }

    /** The page closed one card: close its alert here, and let a deliberate re-trigger ring again. */
    static void dismissFromPage(Context context, String ref) {
        AlarmFirePipeline.forgetUnkeyedFires();
        dismissMatching(context, ref, "", "", 0L);
    }

    /** Unkeyed "silence everything" from the page. Keyed dedupe entries stay, so nothing rings twice. */
    static void cancelAllActiveAlarms(Context context) {
        AlarmVoiceHub.stop(-1);
        synchronized (ExactAlarmScheduler.class) {
            AlarmFirePipeline.forgetUnkeyedFires();
            SnoozeStore.disarmAll();
            AlarmAudioEngine.stopRinging();
            CloudSignalClient.stopWatching();
            if (context == null) return;
            closeAlarmUi(context, -1);
            for (ActiveAlertStore.Entry e : ActiveAlertStore.all(context)) {
                if (!PrayerSilence.isSilentNotification(context, e.notifId)) cancelNotification(context, e.notifId);
            }
            ActiveAlertStore.clear(context);
            DayRhythmSyncService.advanceScheduleIfExpired(context);
        }
    }

    private static void cancelNotification(Context context, int notifId) {
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(notifId);
        }
    }
}
