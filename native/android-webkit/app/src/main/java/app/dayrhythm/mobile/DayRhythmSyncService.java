package app.dayrhythm.mobile;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.SystemClock;
import android.util.Log;

/**
 * 24/7 Special-Use Foreground Service for OnePlus 12R (immune to Android 14/15 6-hour dataSync timeout):
 * 1. Persistent Ongoing Countdown Notification showing next Calendar/Task/Water/Prayer/Medication.
 * 2. Native OnePlus 12R Dynamic Island / OxygenOS Live Alerts capsule activating at T-5m or T-10m
 *    with Emoji + live MM:SS seconds countdown.
 * 3. Automatic self-revival onTaskRemoved + resilient background WebSocket & network recovery relay.
 *
 * This class coordinates the lifecycle and intent routing; the work lives in the helpers it owns.
 */
public class DayRhythmSyncService extends Service {
    static final String TAG = "DayRhythmSyncService";
    public static final String CHANNEL_KEEPALIVE = "dayrhythm_keepalive_v2";
    public static final String CHANNEL_LIVE_ALERTS = "dayrhythm_live_alerts_v3";
    public static final String ACTION_WS_SYNC_MESSAGE = "app.dayrhythm.mobile.WS_SYNC_MESSAGE";
    public static final String ACTION_UPDATE_AVAILABLE = "app.dayrhythm.mobile.UPDATE_AVAILABLE";
    public static final String ACTION_NETWORK_RECOVERED = "app.dayrhythm.mobile.NETWORK_RECOVERED";
    public static final String ACTION_UPDATE_LIVE_STATUS = "app.dayrhythm.mobile.UPDATE_LIVE_STATUS";
    public static final String ACTION_SCHEDULE_UPDATED = "app.dayrhythm.mobile.SCHEDULE_UPDATED";
    public static final String ACTION_ADVANCE_SCHEDULE = "app.dayrhythm.mobile.ADVANCE_SCHEDULE";
    public static final String ACTION_REFRESH_NOTIF = "app.dayrhythm.mobile.REFRESH_NOTIF";
    public static final String ACTION_RECONNECT_WS = "app.dayrhythm.mobile.RECONNECT_WS";
    public static final String EXTRA_WS_PAYLOAD = "ws_payload";
    public static final String EXTRA_UPDATE_TAG = "update_tag";
    public static final String EXTRA_UPDATE_URL = "update_url";
    public static final int NOTIF_UNIFIED_ID = 1001;
    static final int NOTIF_KEEPALIVE_ID = NOTIF_UNIFIED_ID;

    private static volatile DayRhythmSyncService instance = null;

    final Handler handler = new Handler(Looper.getMainLooper());
    volatile boolean isDestroyed = false;
    private boolean foregroundPromoted = false;

    // Helpers only store the service reference here; none touches the Context before onCreate.
    final LiveState state = new LiveState(this);
    final ScheduleAdvancer schedule = new ScheduleAdvancer(this);
    final LiveCountdownTicker ticker = new LiveCountdownTicker(this);
    final LiveStatusNotificationBuilder notifications = new LiveStatusNotificationBuilder(this);
    final LiveAlertCapsule capsule = new LiveAlertCapsule(this);
    final SpircSyncClient spirc = new SpircSyncClient(this);
    final SpircOutboundFrames outbound = new SpircOutboundFrames(this);
    final NetworkRecoveryWatcher network = new NetworkRecoveryWatcher(this);
    final BatteryChargeMonitor battery = new BatteryChargeMonitor(this);

    public static boolean isRunning() {
        DayRhythmSyncService svc = instance;
        return svc != null && !svc.isDestroyed;
    }

    public static boolean hasPersistedLiveState(Context context) {
        if (context == null) return false;
        try {
            SharedPreferences live = context.getSharedPreferences(LiveState.PREFS_LIVE, MODE_PRIVATE);
            if (live.getLong(LiveState.EXTRA_LIVE_TARGET_MS, 0L) > 0L
                    || !live.getString(LiveState.EXTRA_LIVE_TITLE, "").isEmpty()) {
                return true;
            }
            SharedPreferences alarms = context.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, MODE_PRIVATE);
            String cached = alarms.getString(ReminderAlarmReceiver.KEY_CACHED_SCHEDULE, "");
            return cached != null && !cached.trim().isEmpty();
        } catch (Exception ignored) {
            return false;
        }
    }

    public static void restartIfActive(Context context) {
        if (context == null) return;
        if (isRunning()) {
            onScheduleUpdated(context);
        } else if (hasPersistedLiveState(context)) {
            startServiceCompat(context);
        }
    }

    public static void startServiceCompat(Context context) {
        SyncServiceIntents.start(context, new Intent(context, DayRhythmSyncService.class));
    }

    public static void pushLiveStatus(
            Context context, String emoji, String title, String statusLabel,
            long targetEpochMs, boolean liveAlertsEnabled, int leadMinutes, boolean persistentNotifEnabled
    ) {
        pushLiveStatus(context, emoji, title, statusLabel, "general", targetEpochMs, liveAlertsEnabled,
                leadMinutes, false, true, persistentNotifEnabled, "", "", "", "");
    }

    public static void pushLiveStatus(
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

    public static void pushLiveStatus(
            Context context, String emoji, String title, String statusLabel, String kind,
            long targetEpochMs, boolean liveAlertsEnabled, int leadMinutes,
            boolean liveAlertsAlwaysOn, boolean liveAlertsShowCharging, boolean persistentNotifEnabled,
            String description, String clockLabel, String nextUpSummary, String hydrationSummary,
            String scheduleEmoji, String scheduleTitle, String scheduleStatusLabel,
            String scheduleDescription, String scheduleClockLabel, long scheduleTargetEpochMs,
            String scheduleNextUpSummary
    ) {
        SyncServiceIntents.pushLiveStatus(context, emoji, title, statusLabel, kind, targetEpochMs,
                liveAlertsEnabled, leadMinutes, liveAlertsAlwaysOn, liveAlertsShowCharging,
                persistentNotifEnabled, description, clockLabel, nextUpSummary, hydrationSummary,
                scheduleEmoji, scheduleTitle, scheduleStatusLabel, scheduleDescription,
                scheduleClockLabel, scheduleTargetEpochMs, scheduleNextUpSummary);
    }

    public static void reconnectWebSocketIfNeeded(Context context) {
        SyncServiceIntents.startAction(context, ACTION_RECONNECT_WS);
    }

    public static void refreshServiceNotification(Context context) {
        SyncServiceIntents.startAction(context, ACTION_REFRESH_NOTIF);
    }

    public static void onScheduleUpdated(Context context) {
        SyncServiceIntents.startAction(context, ACTION_SCHEDULE_UPDATED);
    }

    public static void advanceScheduleIfExpired(Context context) {
        SyncServiceIntents.startAction(context, ACTION_ADVANCE_SCHEDULE);
    }

    public static void sendSpircDismiss(Context context, String action, String alertId, String occurrenceKey,
                                        String hydrationDateKey, String waterOpId) {
        DayRhythmSyncService svc = instance;
        if (svc == null) return;
        svc.outbound.sendDismiss(action, alertId, occurrenceKey, hydrationDateKey, waterOpId);
    }

    public static void sendSpircTrigger(Context context, String title, String bodyText, String kind, int snoozeMinutes, long startedAtMs,
                                        String privacyEmoji, String sourceLabel, String occurrenceKey,
                                        String soundFamily, boolean muted) {
        DayRhythmSyncService svc = instance;
        if (svc == null) return;
        svc.outbound.sendTrigger(title, bodyText, kind, snoozeMinutes, startedAtMs,
                privacyEmoji, sourceLabel, occurrenceKey, soundFamily, muted);
    }

    /** Called from the web app (JS bridge) whenever the limit or the on/off switch changes. */
    public static void saveChargeLimitSettings(Context context, int limitPct, boolean enabled) {
        BatteryChargeMonitor.saveSettings(context, limitPct, enabled);
        DayRhythmSyncService svc = instance;
        if (svc != null) svc.handler.post(svc.battery::reevaluate);
    }

    /** Cold-start only: promote once so startForegroundService never times out; warm starts skip. */
    private void ensureForeground() {
        if (!foregroundPromoted) startForegroundCompat(notifications.build());
    }

    private void startForegroundCompat(Notification notif) {
        foregroundPromoted = true;
        notifications.markPosted();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            startForeground(NOTIF_KEEPALIVE_ID, notif, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        } else {
            startForeground(NOTIF_KEEPALIVE_ID, notif);
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        state.restore();
        if (state.liveTargetEpochMs <= System.currentTimeMillis() + 1000L) {
            schedule.advanceToNextScheduledEvent();
        } else {
            schedule.reconcileStatusPush();
        }
        notifications.createNotificationChannels();
        capsule.cancel();
        UpdateCheckWorker.schedulePeriodicCheck(this);

        spirc.initClient();
        network.register();
        battery.register();
        handler.postDelayed(network.cloudSignalPollRunnable, 3000L);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (intent != null && BatteryChargeMonitor.ACTION_CHARGE_LOOP_TICK.equals(intent.getAction())) {
            battery.runChargeLoopTick();
            return START_STICKY;
        }

        battery.reevaluate();
        if (intent != null && ACTION_REFRESH_NOTIF.equals(intent.getAction())) {
            startForegroundCompat(notifications.build());
            return START_STICKY;
        }

        if (intent != null && ACTION_RECONNECT_WS.equals(intent.getAction())) {
            ensureForeground();
            spirc.reconnectIfStale();
            return START_STICKY;
        }

        if (intent != null && (ACTION_SCHEDULE_UPDATED.equals(intent.getAction()) || ACTION_ADVANCE_SCHEDULE.equals(intent.getAction()))) {
            schedule.advanceToNextScheduledEvent();
            ensureForeground();
            return START_STICKY;
        }

        if (intent != null && ACTION_UPDATE_LIVE_STATUS.equals(intent.getAction())) {
            state.applyStatusExtras(intent);
            schedule.reconcileStatusPush();
            if (state.liveTargetEpochMs <= System.currentTimeMillis() + 1000L
                    && !"none".equals(state.liveKind) && !"done".equals(state.liveKind)) {
                schedule.advanceToNextScheduledEvent();
                ensureForeground();
            } else {
                state.persist();
                startForegroundCompat(notifications.build());
                ticker.restart();
            }
            return START_STICKY;
        }

        startForegroundCompat(notifications.build());
        ticker.restart();
        spirc.connect();
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // Keep background countdown & alarms alive even if the user swipes the app away from recents
        try {
            Intent restart = new Intent(getApplicationContext(), DayRhythmSyncService.class);
            PendingIntent pi = PendingIntent.getService(
                    getApplicationContext(),
                    9901,
                    restart,
                    PendingIntent.FLAG_ONE_SHOT | PendingIntent.FLAG_IMMUTABLE
            );
            AlarmManager am = (AlarmManager) getSystemService(ALARM_SERVICE);
            if (am != null) {
                am.set(AlarmManager.ELAPSED_REALTIME, SystemClock.elapsedRealtime() + 2000L, pi);
            }
        } catch (Exception e) {
            Log.w(TAG, "schedule self-restart failed", e);
        }
        super.onTaskRemoved(rootIntent);
    }

    @Override
    public void onDestroy() {
        isDestroyed = true;
        if (instance == this) instance = null;
        ticker.stop();
        handler.removeCallbacks(network.cloudSignalPollRunnable);
        capsule.cancel();
        network.unregister();
        battery.unregister();
        spirc.clearTimers();
        spirc.teardown("service_stopped");
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
