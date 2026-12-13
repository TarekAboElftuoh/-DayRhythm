package app.dayrhythm.mobile;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class BootReceiver extends BroadcastReceiver {
    private static final String ACTION_QUICKBOOT_POWERON = "android.intent.action.QUICKBOOT_POWERON";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null || intent.getAction() == null) return;
        String action = intent.getAction();

        boolean isBootOrUpgrade = Intent.ACTION_BOOT_COMPLETED.equals(action)
                || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || ACTION_QUICKBOOT_POWERON.equals(action);
        boolean isTimeOrZoneChange = Intent.ACTION_TIME_CHANGED.equals(action)
                || Intent.ACTION_TIMEZONE_CHANGED.equals(action);

        if (!isBootOrUpgrade && !isTimeOrZoneChange) {
            return;
        }

        if (isTimeOrZoneChange && DayRhythmSyncService.isRunning()) {
            DayRhythmSyncService.onScheduleUpdated(context);
        } else if (isBootOrUpgrade || DayRhythmSyncService.hasPersistedLiveState(context)) {
            SyncServiceIntents.restoreFromBroadcast(context, action);
        }
        if (isBootOrUpgrade) UpdateCheckWorker.schedulePeriodicCheck(context);

        final Context appContext = context.getApplicationContext();
        final PendingResult pendingResult = goAsync();
        new Thread(() -> {
            try {
                ExactAlarmScheduler.restore(appContext, Intent.ACTION_TIMEZONE_CHANGED.equals(action));
            } catch (Throwable ignored) {
            }
            // The target epoch may be unchanged: force a repost so the countdown re-reads the clock.
            if (isTimeOrZoneChange && DayRhythmSyncService.isRunning()) {
                DayRhythmSyncService.refreshServiceNotification(appContext);
            }
            try {
                ScreenShieldScheduler.rearmFromCache(appContext);
            } catch (Throwable ignored) {
            }
            try {
                WidgetBoundaryScheduler.refreshAndRearm(appContext);
            } catch (Throwable ignored) {
            } finally {
                pendingResult.finish();
            }
        }, "DayRhythmBootReschedule").start();
    }
}
