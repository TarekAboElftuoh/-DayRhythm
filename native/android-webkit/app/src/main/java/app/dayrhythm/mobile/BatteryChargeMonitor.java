package app.dayrhythm.mobile;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.os.BatteryManager;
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
    private long chargeSessionStartMs = 0L;
    private int chargeSessionStartLevel = -1;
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
                int status = sticky.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
                int plugged = sticky.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0);
                boolean charging = plugged != 0 && (status == BatteryManager.BATTERY_STATUS_CHARGING
                        || status == BatteryManager.BATTERY_STATUS_FULL);
                int pct = BatteryTelemetry.readCapacityPercent(service, sticky);
                if (pct < 0) pct = lastBroadcastBatteryLevel;
                SharedPreferences sp = chargePrefs();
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

    private SharedPreferences chargePrefs() {
        return service.getSharedPreferences(PREFS_CHARGE, Context.MODE_PRIVATE);
    }

    static void saveSettings(Context context, int limitPct, boolean enabled) {
        int safe = Math.max(60, Math.min(100, limitPct));
        context.getSharedPreferences(PREFS_CHARGE, Context.MODE_PRIVATE).edit()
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
        int status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
        int plugged = intent.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0);

        String action = intent.getAction();
        boolean charging = plugged != 0 && (status == BatteryManager.BATTERY_STATUS_CHARGING
                || status == BatteryManager.BATTERY_STATUS_FULL);
        if (Intent.ACTION_POWER_DISCONNECTED.equals(action)) {
            charging = false;
        } else if (Intent.ACTION_POWER_CONNECTED.equals(action)) {
            charging = true;
        }

        SharedPreferences sp = chargePrefs();
        int limit = sp.getInt(KEY_CHARGE_LIMIT, 90);
        boolean enabled = sp.getBoolean(KEY_CHARGE_ALERT_ENABLED, true);
        long nowMs = System.currentTimeMillis();

        // 1. When disconnected / unplugged:
        if (!charging) {
            service.handler.removeCallbacks(chargeLoopRunnable);
            cancelChargeLoopAlarm();
            chargeSessionStartMs = 0L;
            chargeSessionStartLevel = -1;
            if (chargeAlertFiredThisSession) {
                chargeAlertFiredThisSession = false; // re-arm for next charge
                // Instantly silence the charge alert and close its lockscreen card!
                ReminderAlarmReceiver.dismissMatching(service, "", "charge", "unplugged", 0L);
                ReminderAlarmReceiver.notifyWebDismissed("", "charge", "unplugged");
                // Instantly notify PC to silence smart charge alert and close popup!
                CloudSignalClient.sendAlarmDismiss(service, "unplugged",
                        new AlertIdentity("", "charge", "charge", ""), null, null);
            }
            if (lastBroadcastCharging || lastBroadcastBatteryLevel != pct) {
                lastBroadcastCharging = false;
                lastBroadcastBatteryLevel = pct;
                lastBroadcastEtaMinutes = -1;
                ChargeTelemetryBroadcaster.broadcast(service, pct, false, 0, limit);
                service.notifications.refresh();
            }
            return;
        }

        // Pre-limit watchdog: re-check even if OxygenOS stops sending battery broadcasts.
        if (chargeAlertFiredThisSession && limit != lastBroadcastLimit && pct < limit) {
            chargeAlertFiredThisSession = false;
            service.handler.removeCallbacks(chargeLoopRunnable);
        }
        if (enabled && !chargeAlertFiredThisSession && pct < limit) scheduleChargeLoopAlarm(limit - pct <= 3 ? 60_000L : 180_000L);
        else if (!enabled) cancelChargeLoopAlarm();

        // 2. When charging: only recompute & notify when %, charging state, or limit actually changed
        boolean crossing = enabled && pct >= limit && !chargeAlertFiredThisSession;
        if (!crossing && pct == lastBroadcastBatteryLevel && lastBroadcastCharging && limit == lastBroadcastLimit) {
            return;
        }

        if (chargeSessionStartMs == 0L || chargeSessionStartLevel < 0 || pct < chargeSessionStartLevel) {
            chargeSessionStartMs = nowMs;
            chargeSessionStartLevel = pct;
        }

        int etaMinutes = -1;
        if (pct < limit) {
            double rate = 3.5; // default estimate for OnePlus 12R SuperVOOC (%/min)
            long elapsedMs = nowMs - chargeSessionStartMs;
            int deltaPct = pct - chargeSessionStartLevel;
            if (deltaPct >= 2 && elapsedMs >= 30_000L) {
                double observed = (double) deltaPct / (elapsedMs / 60_000.0);
                if (observed >= 0.5 && observed <= 15.0) {
                    rate = observed;
                }
            }
            etaMinutes = Math.max(1, Math.min(240, (int) Math.ceil((limit - pct) / rate)));
        }

        lastBroadcastEtaMinutes = etaMinutes;
        lastBroadcastLimit = limit;
        lastBroadcastBatteryLevel = pct;
        lastBroadcastCharging = true;

        // 3. Broadcast live battery telemetry to PC and refresh charging capsule
        ChargeTelemetryBroadcaster.broadcast(service, pct, true, etaMinutes, limit);
        service.notifications.refresh();

        // 4. Trigger alert when reaching limit (default 90%) — 1m ring / 5m wait loop until unplugged
        if (crossing) {
            chargeAlertFiredThisSession = true;
            service.handler.removeCallbacks(chargeLoopRunnable);
            ringChargeLimitAlarm(pct);
            service.handler.postDelayed(chargeLoopRunnable, CHARGE_LOOP_CYCLE_MS);
            scheduleChargeLoopAlarm(CHARGE_LOOP_CYCLE_MS);
            // Broadcast trigger to PC so desktop card pops up simultaneously
            ChargeTelemetryBroadcaster.broadcast(service, pct, true, 0, limit);
        }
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
        int limit = chargePrefs().getInt(KEY_CHARGE_LIMIT, 90);
        if (lastBroadcastBatteryLevel >= 0) {
            ChargeTelemetryBroadcaster.broadcast(service, lastBroadcastBatteryLevel, lastBroadcastCharging, -1, limit);
        }
    }
}
