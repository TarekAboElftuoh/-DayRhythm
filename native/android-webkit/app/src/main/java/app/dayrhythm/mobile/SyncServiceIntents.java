package app.dayrhythm.mobile;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.os.Build;
import android.os.SystemClock;
import android.util.Log;

import static app.dayrhythm.mobile.LiveState.*;

/** Builds and starts the intents that target DayRhythmSyncService. */
final class SyncServiceIntents {
    private static final String TAG = DayRhythmSyncService.TAG;
    static final String EXTRA_FOREGROUND = "dayrhythm_foreground_start";

    private SyncServiceIntents() {
    }

    static boolean start(Context context, Intent intent) {
        return start(context, intent, false);
    }

    private static boolean start(Context context, Intent intent, boolean backgroundAllowed) {
        try {
            // MainActivity starts sync in onCreate, before onResume sets isInForeground.
            if (DayRhythmSyncService.isRunning() || MainActivity.isInForeground
                    || (intent.getAction() == null && context instanceof MainActivity)) {
                return context.startService(intent) != null;
            }
            if (!backgroundAllowed) return false;
            ensureLiveChannel(context);
            intent.putExtra(EXTRA_FOREGROUND, true);
            return context.startForegroundService(intent) != null;
        } catch (Exception e) {
            Log.w(TAG, "start service failed: " + intent.getAction(), e);
            return false;
        }
    }

    static void restoreFromBroadcast(Context context, String action) {
        boolean exempt = Build.VERSION.SDK_INT < Build.VERSION_CODES.S
                || Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
                || Intent.ACTION_TIME_CHANGED.equals(action) || Intent.ACTION_TIMEZONE_CHANGED.equals(action);
        SharedPreferences live = context.getSharedPreferences(PREFS_LIVE, Context.MODE_PRIVATE);
        boolean countdown = live.getBoolean(EXTRA_PERSISTENT_NOTIF_ENABLED, true)
                || live.getBoolean(EXTRA_LIVE_ALERTS_ENABLED, true);
        boolean needed = BatteryChargeMonitor.alertsEnabled(context)
                || (countdown && DayRhythmSyncService.hasPersistedLiveState(context));
        start(context, new Intent(context, DayRhythmSyncService.class), exempt && needed);
    }

    static void ensureLiveChannel(Context context) {
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) throw new IllegalStateException("Notification service unavailable");
        String id = DayRhythmSyncService.CHANNEL_LIVE_ALERTS;
        if (nm.getNotificationChannel(id) != null) return;
        NotificationChannel liveAlerts = new NotificationChannel(id,
                "العد التنازلي للمهمة القادمة (Live Alert)", NotificationManager.IMPORTANCE_DEFAULT);
        liveAlerts.setDescription("يعرض اسم المهمة القادمة والعد التنازلي التفاعلي بجوار ثقب الكاميرا (OnePlus 12R)");
        liveAlerts.setShowBadge(false);
        liveAlerts.setSound(null, null);
        liveAlerts.enableVibration(false);
        liveAlerts.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(liveAlerts);
        if (nm.getNotificationChannel(id) == null) throw new IllegalStateException("Live channel unavailable");
    }

    static void prepareOtherChannels(Context context) {
        NotificationManager nm = context.getSystemService(NotificationManager.class);
        if (nm == null) return;
        try {
            nm.deleteNotificationChannel("dayrhythm_live_alerts_v1");
            nm.deleteNotificationChannel("dayrhythm_live_alerts_v2");
            nm.deleteNotificationChannel(DayRhythmSyncService.CHANNEL_KEEPALIVE);
            ReminderAlarmReceiver.ensureAlarmChannel(context);
        } catch (RuntimeException e) {
            Log.w(TAG, "Alarm channel setup failed", e);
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
    static void startChargeTick(Context context, boolean exact) {
        DayRhythmSyncService svc = DayRhythmSyncService.running();
        if (svc != null) {
            svc.battery.runChargeLoopTick();
            return;
        }
        try {
            if (!BatteryChargeMonitor.alertsEnabled(context)) return;
            Intent battery = context.getApplicationContext()
                    .registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            if (battery != null && BatteryTelemetry.isCharging(battery)) {
                Intent tick = new Intent(context, DayRhythmSyncService.class)
                        .setAction(BatteryChargeMonitor.ACTION_CHARGE_LOOP_TICK);
                if (start(context, tick, exact || Build.VERSION.SDK_INT < Build.VERSION_CODES.S)) return;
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
