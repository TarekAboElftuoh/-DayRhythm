package app.dayrhythm.mobile;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.os.PowerManager;
import android.os.SystemClock;
import android.util.Log;

/**
 * Charge-limit alert and live battery LAN sync (works with the app closed).
 * Keeping a Li-ion battery at 100% on the charger shortens its life, so ring once per
 * charging session when the level reaches the user's limit (default 90%).
 * Instantly silences the alarm on both phone and PC when the charger is unplugged!
 */
final class BatteryChargeMonitor {
    private static final String TAG = DayRhythmSyncService.TAG;
    private static final String PREFS_CHARGE = "dayrhythm_charge_limit_prefs";
    private static final String KEY_CHARGE_LIMIT = "charge_limit_pct";
    private static final String KEY_CHARGE_ALERT_ENABLED = "charge_alert_enabled";
    private static final long CHARGE_LOOP_CYCLE_MS = 6L * 60_000L; // 1m ring + 5m wait
    static final String ACTION_CHARGE_LOOP_TICK = "app.dayrhythm.mobile.CHARGE_LOOP_TICK";

    private final DayRhythmSyncService service;
    private BroadcastReceiver chargeLimitReceiver;
    private boolean chargeAlertFiredThisSession = false;
    int lastBroadcastBatteryLevel = -1;
    boolean lastBroadcastCharging = false;
    int lastBroadcastEtaMinutes = -1;
    int lastBroadcastLimit = 90;

    private final Runnable chargeLoopRunnable = new Runnable() {
        @Override
        public void run() {
            if (service.isDestroyed || !chargeAlertFiredThisSession) return;
            PowerManager.WakeLock wl = null;
            try {
                PowerManager pm = (PowerManager) service.getSystemService(Context.POWER_SERVICE);
                if (pm != null) {
                    wl = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "dayrhythm:chargeLoop");
                    wl.acquire(20_000L);
                }
            } catch (Exception e) {
                Log.w(TAG, "charge loop wake lock failed", e);
            }
            try {
                Intent sticky = service.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
                if (sticky == null) return;
                boolean charging = BatteryTelemetry.isCharging(sticky);
                int pct = BatteryTelemetry.readCapacityPercent(service, sticky);
                if (pct < 0) pct = lastBroadcastBatteryLevel;
                SharedPreferences sp = chargePrefs(service);
                int limit = sp.getInt(KEY_CHARGE_LIMIT, 90);
                boolean enabled = sp.getBoolean(KEY_CHARGE_ALERT_ENABLED, true);

                if (charging && enabled && pct >= limit) {
                    ringChargeLimitAlarm(pct);
                    service.handler.removeCallbacks(this);
                    service.handler.postDelayed(this, CHARGE_LOOP_CYCLE_MS);
                    scheduleChargeLoopAlarm(CHARGE_LOOP_CYCLE_MS);
                } else if (!charging) {
                    chargeAlertFiredThisSession = false;
                    cancelChargeLoopAlarm();
                }
            } catch (Exception e) {
                Log.w(TAG, "charge loop tick failed", e);
            }
        }
    };

    BatteryChargeMonitor(DayRhythmSyncService service) {
        this.service = service;
    }

    private static SharedPreferences chargePrefs(Context context) {
        return context.getSharedPreferences(PREFS_CHARGE, Context.MODE_PRIVATE);
    }

    static int readChargeLimitPct(Context context) {
        return chargePrefs(context).getInt(KEY_CHARGE_LIMIT, 90);
    }

    static void saveSettings(Context context, int limitPct, boolean enabled) {
        int safe = Math.max(60, Math.min(100, limitPct));
        chargePrefs(context).edit()
                .putInt(KEY_CHARGE_LIMIT, safe)
                .putBoolean(KEY_CHARGE_ALERT_ENABLED, enabled)
                .apply();
    }

    /** Checks the current battery state without waiting for the next broadcast. */
    void reevaluate() {
        if (service.isDestroyed) return;
        try {
            onBatteryIntent(service.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED)));
        } catch (Exception e) {
            Log.w(TAG, "charge settings re-evaluation failed", e);
        }
    }

    void runChargeLoopTick() {
        if (!chargeAlertFiredThisSession) {
            reevaluate();
            return;
        }
        service.handler.removeCallbacks(chargeLoopRunnable);
        chargeLoopRunnable.run();
    }

    private void ringChargeLimitAlarm(int pct) {
        ReminderAlarmReceiver.triggerImmediateNativeAlarm(
                service,
                "🔋 الشحن وصل " + pct + "%",
                "افصل الشاحن لحماية البطارية",
                "charge",
                true,
                5
        );
    }

    private PendingIntent chargeLoopPendingIntent() {
        Intent i = new Intent(service.getApplicationContext(), DayRhythmSyncService.class);
        i.setAction(ACTION_CHARGE_LOOP_TICK);
        return PendingIntent.getService(service.getApplicationContext(), 9902, i,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    /** Doze-proof fallback: Handler freezes with screen off, AlarmManager does not. */
    private void scheduleChargeLoopAlarm(long delayMs) {
        try {
            AlarmManager am = (AlarmManager) service.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            long at = SystemClock.elapsedRealtime() + delayMs;
            PendingIntent pi = chargeLoopPendingIntent();
            try {
                am.setExactAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pi);
            } catch (SecurityException se) {
                am.setAndAllowWhileIdle(AlarmManager.ELAPSED_REALTIME_WAKEUP, at, pi);
            }
        } catch (Exception e) {
            Log.w(TAG, "schedule charge loop alarm failed", e);
        }
    }

    private void cancelChargeLoopAlarm() {
        try {
            AlarmManager am = (AlarmManager) service.getSystemService(Context.ALARM_SERVICE);
            if (am != null) am.cancel(chargeLoopPendingIntent());
        } catch (Exception e) {
            Log.w(TAG, "cancel charge loop alarm failed", e);
        }
    }

    private void onBatteryIntent(Intent intent) {
        if (intent == null) return;
        int pct = BatteryTelemetry.readCapacityPercent(service, intent);
        if (pct < 0) return;
        String action = intent.getAction();
        boolean charging = BatteryTelemetry.isCharging(intent);
        if (Intent.ACTION_POWER_DISCONNECTED.equals(action)) {
            charging = false;
        } else if (Intent.ACTION_POWER_CONNECTED.equals(action)) {
            charging = true;
        }

        SharedPreferences sp = chargePrefs(service);
        int limit = sp.getInt(KEY_CHARGE_LIMIT, 90);
        boolean enabled = sp.getBoolean(KEY_CHARGE_ALERT_ENABLED, true);
        Integer eta = BatteryTelemetry.readChargeEtaMinutes(service, pct, charging, limit);
        // The broadcaster uses a negative value for an unknown ETA.
        int etaMinutes = eta != null ? eta : -1;

        if (!charging) {
            service.handler.removeCallbacks(chargeLoopRunnable);
            cancelChargeLoopAlarm();
            if (chargeAlertFiredThisSession) {
                chargeAlertFiredThisSession = false; // re-arm for next charge
                // Instantly silence the charge alert and close its lockscreen card!
                ReminderAlarmReceiver.dismissMatching(service, "", "charge", "unplugged", 0L);
                ReminderAlarmReceiver.notifyWebDismissed("", "charge", "unplugged");
                // Instantly notify PC to silence smart charge alert and close popup!
                CloudSignalClient.sendAlarmDismiss(service, "unplugged",
                        new AlertIdentity("", "charge", "charge", ""), null, null);
            }
            publishTelemetry(pct, false, etaMinutes, limit, false);
            return;
        }

        // Pre-limit watchdog: re-check even if OxygenOS stops sending battery broadcasts.
        if (chargeAlertFiredThisSession && limit != lastBroadcastLimit && pct < limit) {
            chargeAlertFiredThisSession = false;
            service.handler.removeCallbacks(chargeLoopRunnable);
        }
        if (enabled && !chargeAlertFiredThisSession && pct < limit) scheduleChargeLoopAlarm(limit - pct <= 3 ? 60_000L : 180_000L);
        else if (!enabled) cancelChargeLoopAlarm();

        boolean crossing = enabled && pct >= limit && !chargeAlertFiredThisSession;
        if (crossing) {
            chargeAlertFiredThisSession = true;
            service.handler.removeCallbacks(chargeLoopRunnable);
            ringChargeLimitAlarm(pct);
            service.handler.postDelayed(chargeLoopRunnable, CHARGE_LOOP_CYCLE_MS);
            scheduleChargeLoopAlarm(CHARGE_LOOP_CYCLE_MS);
        }
        publishTelemetry(pct, true, etaMinutes, limit, crossing);
    }

    private void publishTelemetry(int pct, boolean charging, int etaMinutes, int limit, boolean force) {
        if (!force && pct == lastBroadcastBatteryLevel && charging == lastBroadcastCharging
                && limit == lastBroadcastLimit && etaMinutes == lastBroadcastEtaMinutes) return;
        lastBroadcastBatteryLevel = pct;
        lastBroadcastCharging = charging;
        lastBroadcastEtaMinutes = etaMinutes;
        lastBroadcastLimit = limit;
        ChargeTelemetryBroadcaster.broadcast(service, pct, charging, etaMinutes, limit);
        service.notifications.refresh();
    }

    void register() {
        chargeLimitReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context context, Intent intent) {
                onBatteryIntent(intent);
            }
        };
        try {
            IntentFilter filter = new IntentFilter();
            filter.addAction(Intent.ACTION_BATTERY_CHANGED);
            filter.addAction(Intent.ACTION_POWER_CONNECTED);
            filter.addAction(Intent.ACTION_POWER_DISCONNECTED);
            service.registerReceiver(chargeLimitReceiver, filter);
        } catch (Exception e) {
            Log.w(TAG, "register charge watcher failed", e);
        }
    }

    void unregister() {
        try {
            if (chargeLimitReceiver != null) service.unregisterReceiver(chargeLimitReceiver);
        } catch (Exception e) {
            Log.w(TAG, "unregister charge watcher failed", e);
        }
    }

    /** Re-sends the last known battery state once the WebSocket (re)opens. */
    void rebroadcastLastTelemetry() {
        if (lastBroadcastBatteryLevel >= 0) {
            ChargeTelemetryBroadcaster.broadcast(service, lastBroadcastBatteryLevel, lastBroadcastCharging,
                    lastBroadcastEtaMinutes, lastBroadcastLimit);
        }
    }
}
