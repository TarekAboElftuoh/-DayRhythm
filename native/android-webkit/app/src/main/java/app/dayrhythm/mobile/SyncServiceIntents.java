package app.dayrhythm.mobile;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.Build;
import android.os.SystemClock;
import android.util.Log;

import static app.dayrhythm.mobile.LiveState.*;

/** Builds and starts the intents that target DayRhythmSyncService. */
final class SyncServiceIntents {
    private static final String TAG = DayRhythmSyncService.TAG;

    private SyncServiceIntents() {
    }

    static boolean start(Context context, Intent intent) {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                context.startForegroundService(intent);
            } else {
                context.startService(intent);
            }
            return true;
        } catch (Exception e) {
            Log.w(TAG, "start service failed: " + intent.getAction(), e);
            return false;
        }
    }

    static boolean startAction(Context context, String action) {
        if (context == null) return false;
        try {
            Intent intent = new Intent(context, DayRhythmSyncService.class);
            intent.setAction(action);
            return start(context, intent);
        } catch (Exception e) {
            Log.w(TAG, "start action failed: " + action, e);
            return false;
        }
    }

    /** A live service ticks in-process; a denied start (inexact alarm) re-arms instead of ending the loop. */
    static void startChargeTick(Context context) {
        DayRhythmSyncService svc = DayRhythmSyncService.running();
        if (svc != null) {
            svc.battery.runChargeLoopTick();
            return;
        }
        if (startAction(context, BatteryChargeMonitor.ACTION_CHARGE_LOOP_TICK)) return;
        try {
            Intent battery = context.getApplicationContext()
                    .registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (battery != null && BatteryTelemetry.isCharging(battery)) {
                BatteryChargeMonitor.scheduleChargeLoopAlarm(context, 180_000L);
            }
        } catch (RuntimeException e) {
            Log.w(TAG, "charge tick re-arm failed", e);
        }
    }

    static void scheduleSelfRestart(Context service) {
        try {
            Intent restart = new Intent(service.getApplicationContext(), DayRhythmSyncService.class);
            PendingIntent pi = PendingIntent.getService(
                    service.getApplicationContext(),
                    9901,
                    restart,
                    PendingIntent.FLAG_ONE_SHOT | PendingIntent.FLAG_IMMUTABLE
            );
            AlarmManager am = (AlarmManager) service.getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                am.set(AlarmManager.ELAPSED_REALTIME, SystemClock.elapsedRealtime() + 2000L, pi);
            }
        } catch (Exception e) {
            Log.w(TAG, "schedule self-restart failed", e);
        }
    }

    /** Immediate status without a separate schedule fallback. */
    static void pushLiveStatus(
            Context context, String emoji, String title, String statusLabel, String kind,
            long targetEpochMs, boolean liveAlertsEnabled, int leadMinutes,
            boolean liveAlertsAlwaysOn, boolean liveAlertsShowCharging, boolean persistentNotifEnabled,
            String description, String clockLabel, String nextUpSummary, String hydrationSummary
    ) {
        pushLiveStatus(context, emoji, title, statusLabel, kind, targetEpochMs, liveAlertsEnabled,
                leadMinutes, liveAlertsAlwaysOn, liveAlertsShowCharging, persistentNotifEnabled,
                description, clockLabel, nextUpSummary, hydrationSummary,
                "", "", "", "", "", 0L, "");
    }

    static void pushLiveStatus(
            Context context,
            String emoji,
            String title,
            String statusLabel,
            String kind,
            long targetEpochMs,
            boolean liveAlertsEnabled,
            int leadMinutes,
            boolean liveAlertsAlwaysOn,
            boolean liveAlertsShowCharging,
            boolean persistentNotifEnabled,
            String description,
            String clockLabel,
            String nextUpSummary,
            String hydrationSummary,
            String scheduleEmoji,
            String scheduleTitle,
            String scheduleStatusLabel,
            String scheduleDescription,
            String scheduleClockLabel,
            long scheduleTargetEpochMs,
            String scheduleNextUpSummary
    ) {
        if (context == null) return;
        Intent intent = new Intent(context, DayRhythmSyncService.class);
        intent.setAction(DayRhythmSyncService.ACTION_UPDATE_LIVE_STATUS);
        intent.putExtra(EXTRA_LIVE_EMOJI, emoji != null ? emoji : "📅");
        intent.putExtra(EXTRA_LIVE_TITLE, title != null ? title : "");
        intent.putExtra(EXTRA_LIVE_STATUS_LABEL, statusLabel != null ? statusLabel : "المهمة القادمة");
        intent.putExtra(EXTRA_LIVE_KIND, kind != null && !kind.isEmpty() ? kind : "general");
        intent.putExtra(EXTRA_LIVE_TARGET_MS, targetEpochMs);
        intent.putExtra(EXTRA_LIVE_ALERTS_ENABLED, liveAlertsEnabled);
        intent.putExtra(EXTRA_LIVE_LEAD_MINUTES, leadMinutes);
        intent.putExtra(EXTRA_LIVE_ALWAYS_ON, liveAlertsAlwaysOn);
        intent.putExtra(EXTRA_LIVE_SHOW_CHARGING, liveAlertsShowCharging);
        intent.putExtra(EXTRA_PERSISTENT_NOTIF_ENABLED, persistentNotifEnabled);
        intent.putExtra(EXTRA_LIVE_DESC, description != null ? description : "");
        intent.putExtra(EXTRA_LIVE_CLOCK_LABEL, clockLabel != null ? clockLabel : "");
        intent.putExtra(EXTRA_LIVE_NEXT_UP, nextUpSummary != null ? nextUpSummary : "");
        intent.putExtra(EXTRA_LIVE_HYDRATION, hydrationSummary != null ? hydrationSummary : "");
        intent.putExtra(EXTRA_SCHED_EMOJI, scheduleEmoji != null ? scheduleEmoji : "");
        intent.putExtra(EXTRA_SCHED_TITLE, scheduleTitle != null ? scheduleTitle : "");
        intent.putExtra(EXTRA_SCHED_STATUS_LABEL, scheduleStatusLabel != null ? scheduleStatusLabel : "");
        intent.putExtra(EXTRA_SCHED_DESC, scheduleDescription != null ? scheduleDescription : "");
        intent.putExtra(EXTRA_SCHED_CLOCK_LABEL, scheduleClockLabel != null ? scheduleClockLabel : "");
        intent.putExtra(EXTRA_SCHED_TARGET_MS, scheduleTargetEpochMs);
        intent.putExtra(EXTRA_SCHED_NEXT_UP, scheduleNextUpSummary != null ? scheduleNextUpSummary : "");
        start(context, intent);
    }
}
