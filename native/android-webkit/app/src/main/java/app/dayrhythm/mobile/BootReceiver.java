package app.dayrhythm.mobile;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;

public class BootReceiver extends BroadcastReceiver {
    private static final String ACTION_QUICKBOOT_POWERON = "android.intent.action.QUICKBOOT_POWERON";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null || intent.getAction() == null) return;
        String action = intent.getAction();
        boolean lockedBoot = Build.VERSION.SDK_INT >= Build.VERSION_CODES.N
                && Intent.ACTION_LOCKED_BOOT_COMPLETED.equals(action);

        boolean isBootOrUpgrade = Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || ACTION_QUICKBOOT_POWERON.equals(action);
        boolean isTimeOrZoneChange = Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action);

        if (!lockedBoot && !isBootOrUpgrade && !isTimeOrZoneChange
                && !android.app.AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED.equals(action)) {
            return;
        }

        Context appContext = context.getApplicationContext();
        PendingResult pendingResult = goAsync();
        android.os.PowerManager.WakeLock wake = AlarmAudioEngine.keepAwake(context, 9000L);
        new Thread(() -> {
            try {
                if (lockedBoot || !DirectBootAlarms.isUnlocked(appContext)) {
                    DirectBootAlarms.restore(appContext, isTimeOrZoneChange ? StaleAlarmCleaner.DELIVERY_GRACE_MS : 0L);
                    return;
                }
                try {
                    ExactAlarmScheduler.restoreAfterGap(appContext, Intent.ACTION_TIMEZONE_CHANGED.equals(action),
                            isBootOrUpgrade ? 0L : StaleAlarmCleaner.DELIVERY_GRACE_MS);
                } catch (RuntimeException failure) {
                    Log.w("DayRhythmBoot", "Could not restore unlocked alarms", failure);
                }
                restoreSync(appContext, action, isTimeOrZoneChange, isBootOrUpgrade);
                // The target epoch may be unchanged: force a repost so the countdown re-reads the clock.
                if (isTimeOrZoneChange && DayRhythmSyncService.isRunning()) {
                    DayRhythmSyncService.refreshServiceNotification(appContext);
                }
                try {
                    ScreenShieldScheduler.rearmFromCache(appContext);
                } catch (RuntimeException failure) {
                    Log.w("DayRhythmBoot", "Could not restore screen shield", failure);
                }
                WidgetBoundaryScheduler.refreshAndRearm(appContext);
            } catch (RuntimeException failure) {
                Log.w("DayRhythmBoot", "Could not refresh boot state", failure);
            } finally {
                if (wake != null && wake.isHeld()) wake.release();
                if (pendingResult != null) pendingResult.finish();
            }
        }, "DayRhythmBootReschedule").start();
    }

    private static void restoreSync(Context context, String action, boolean isTimeOrZoneChange, boolean isBootOrUpgrade) {
        try {
            if (isTimeOrZoneChange && DayRhythmSyncService.isRunning()) {
                DayRhythmSyncService.onScheduleUpdated(context);
            } else if (isBootOrUpgrade || DayRhythmSyncService.hasPersistedLiveState(context)) {
                SyncServiceIntents.restoreFromBroadcast(context, action);
            }
        } catch (RuntimeException failure) {
            Log.w("DayRhythmBoot", "Could not restore sync service", failure);
        }
        if (isBootOrUpgrade) {
            try {
                UpdateCheckWorker.schedulePeriodicCheck(context);
            } catch (RuntimeException failure) {
                Log.w("DayRhythmBoot", "Could not schedule update check", failure);
            }
        }
    }
}
