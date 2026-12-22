package app.dayrhythm.mobile;

import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.util.Log;

/** Special-use foreground service for the live countdown, charge alerts and background sync. */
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
    private final ShieldWakeWatchdog shieldWatchdog = new ShieldWakeWatchdog();

    static DayRhythmSyncService running() { return isRunning() ? instance : null; }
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
            return (cached != null && !cached.trim().isEmpty()) || FocusAlarm.active(context, System.currentTimeMillis()) != null;
        } catch (Exception ignored) {
            return false;
        }
    }

    public static void startServiceCompat(Context context) {
        ExactAlarmScheduler.restoreOnOpen(context);
        SyncServiceIntents.start(context, new Intent(context, DayRhythmSyncService.class));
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

    private void promote(boolean requested) {
        // FGS launches preflight the channel. A denied POST_NOTIFICATIONS still requires promotion.
        if (!requested) SyncServiceIntents.ensureLiveChannel(this);
        Notification initial = new Notification.Builder(this, CHANNEL_LIVE_ALERTS)
                .setSmallIcon(R.drawable.ic_notif_default)
                .setContentTitle(getString(R.string.app_name))
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .build();
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE
                    ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : ServiceInfo.FOREGROUND_SERVICE_TYPE_MANIFEST;
            startForeground(NOTIF_KEEPALIVE_ID, initial, type);
        } else {
            startForeground(NOTIF_KEEPALIVE_ID, initial);
        }
    }

    private void initialize() {
        instance = this;
        state.restore();
        if (state.liveTargetEpochMs <= System.currentTimeMillis() + 1000L) {
            schedule.advanceToNextScheduledEvent();
        } else {
            schedule.reconcileStatusPush();
        }
        SyncServiceIntents.prepareOtherChannels(this);
        capsule.cancel();
        UpdateCheckWorker.schedulePeriodicCheck(this);

        spirc.initClient();
        network.register();
        battery.register();
        shieldWatchdog.register(this);
        handler.postDelayed(network.cloudSignalPollRunnable, 3000L);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        boolean requested = intent != null && intent.getBooleanExtra(SyncServiceIntents.EXTRA_FOREGROUND, false);
        boolean cold = instance != this;
        if (cold || requested) {
            try {
                promote(requested);
            } catch (RuntimeException e) {
                Log.e(TAG, "Foreground promotion failed", e);
                stopSelf(startId);
                return START_NOT_STICKY;
            }
            if (cold) initialize();
            notifications.refresh(!cold);
        }
        if (intent != null && BatteryChargeMonitor.ACTION_CHARGE_LOOP_TICK.equals(intent.getAction())) {
            battery.runChargeLoopTick();
            return START_STICKY;
        }

        battery.reevaluate();
        if (intent != null && ACTION_REFRESH_NOTIF.equals(intent.getAction())) {
            notifications.refresh(true);
            ticker.restart();
            return START_STICKY;
        }

        if (intent != null && ACTION_RECONNECT_WS.equals(intent.getAction())) {
            spirc.reconnectIfStale();
            return START_STICKY;
        }

        if (intent != null && (ACTION_SCHEDULE_UPDATED.equals(intent.getAction()) || ACTION_ADVANCE_SCHEDULE.equals(intent.getAction()))) {
            schedule.advanceToNextScheduledEvent();
            return START_STICKY;
        }

        if (intent != null && ACTION_UPDATE_LIVE_STATUS.equals(intent.getAction())) {
            state.applyStatusExtras(intent);
            schedule.reconcileStatusPush();
            if (state.liveTargetEpochMs <= System.currentTimeMillis() + 1000L
                    && !"none".equals(state.liveKind) && !"done".equals(state.liveKind)) {
                schedule.advanceToNextScheduledEvent();
            } else {
                state.persist();
                notifications.refresh();
                ticker.restart();
            }
            return START_STICKY;
        }

        notifications.refresh();
        ticker.restart();
        spirc.connect();
        return START_STICKY;
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // Keep background countdown & alarms alive even if the user swipes the app away from recents
        SyncServiceIntents.scheduleSelfRestart(this);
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
        shieldWatchdog.unregister(this);
        spirc.clearTimers();
        spirc.teardown("service_stopped");
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
