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

        if (!lockedBoot && !isBootOrUpgrade && !isTimeOrZoneChange) {
            return;
        }

        if (lockedBoot || !DirectBootAlarms.isUnlocked(context)) {
            final PendingResult result = goAsync();
            new Thread(() -> {
                try {
                    DirectBootAlarms.restore(context);
                } catch (RuntimeException failure) {
                    Log.w("DayRhythmBoot", "Locked alarm restore failed", failure);
                } finally {
                    if (result != null) result.finish();
                }
            }, "DayRhythmLockedBoot").start();
            return;
        }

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

        final Context appContext = context.getApplicationContext() == null ? context : context.getApplicationContext();
        final PendingResult pendingResult = goAsync();
        new Thread(() -> {
            try {
                try {
                    ExactAlarmScheduler.restore(appContext, Intent.ACTION_TIMEZONE_CHANGED.equals(action));
                } catch (RuntimeException failure) {
                    Log.w("DayRhythmBoot", "Could not restore unlocked alarms", failure);
                }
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
                if (pendingResult != null) pendingResult.finish();
            }
        }, "DayRhythmBootReschedule").start();
    }
}
