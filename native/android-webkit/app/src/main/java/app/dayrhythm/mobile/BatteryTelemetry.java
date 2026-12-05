package app.dayrhythm.mobile;

import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.os.Build;
import android.os.SystemClock;
import android.webkit.WebView;

/** Live battery telemetry pushed to (and pulled by) the web page. */
final class BatteryTelemetry {
    // Net battery current is a high-current heuristic, independent of charger branding.
    private static final int FAST_CHARGING_CURRENT_MA = 3_000;
    private final MainActivity activity;
    private String lastDispatchedBatteryKey = "";
    private long lastBatteryDispatchMs = 0L;

    BatteryTelemetry(MainActivity activity) {
        this.activity = activity;
    }

    private int computeChargeTimeRemainingMinutes(boolean charging, int pct) {
        if (!charging) return -1;
        if (pct >= 100) return 0;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            try {
                BatteryManager bm = (BatteryManager) activity.getSystemService(Context.BATTERY_SERVICE);
                if (bm != null) {
                    long ms = bm.computeChargeTimeRemaining();
                    if (ms >= 0L) {
                        return (int) Math.max(1L, Math.min(1440L, Math.round(ms / 60_000.0)));
                    }
                }
            } catch (Exception ignored) {
            }
        }
        return -1;
    }

    private String buildBatterySnapshotJson(Reading reading) {
        int etaMin = computeChargeTimeRemainingMinutes(reading.charging, reading.pct);
        String model = (Build.MODEL != null && !Build.MODEL.trim().isEmpty())
                ? Build.MODEL.replace("\\", "").replace("'", "").replace("\"", "")
                : "OnePlus 12R";
        return "{\"levelPct\":" + reading.pct
                + ",\"charging\":" + reading.charging
                + ",\"temperatureC\":" + reading.temperatureC
                + ",\"currentMa\":" + reading.currentMa
                + ",\"fastCharging\":" + reading.fastCharging
                + ",\"thermalGuard\":" + reading.thermalGuard
                + ",\"chargeTimeRemainingMin\":" + etaMin
                + ",\"deviceLabel\":\"" + model + "\"}";
    }

    static int readCapacityPercent(Context context, Intent intent) {
        try {
            BatteryManager manager = context.getSystemService(BatteryManager.class);
            if (manager != null) {
                int capacity = manager.getIntProperty(BatteryManager.BATTERY_PROPERTY_CAPACITY);
                if (capacity >= 1 && capacity <= 100) return capacity;
            }
        } catch (RuntimeException ignored) {
        }
        int level = intent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = intent.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        if (level < 0 || scale <= 0) return -1;
        return Math.max(0, Math.min(100, Math.round(level * 100f / scale)));
    }

    private Reading readBattery(Intent intent) {
        if (intent == null) return null;
        int pct = readCapacityPercent(activity, intent);
        if (pct < 0) return null;
        int status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
        boolean charging = status == BatteryManager.BATTERY_STATUS_CHARGING
                || status == BatteryManager.BATTERY_STATUS_FULL;
        int temperature = intent.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Integer.MIN_VALUE);
        Double temperatureC = temperature == Integer.MIN_VALUE ? null : temperature / 10.0;
        return new Reading(pct, charging, temperatureC, readCurrentMa());
    }

    private Double readCurrentMa() {
        try {
            BatteryManager manager = (BatteryManager) activity.getSystemService(Context.BATTERY_SERVICE);
            if (manager == null) return null;
            long currentUa = manager.getLongProperty(BatteryManager.BATTERY_PROPERTY_CURRENT_NOW);
            return currentUa == Long.MIN_VALUE || currentUa == Integer.MIN_VALUE ? null : currentUa / 1_000.0;
        } catch (RuntimeException ignored) {
            return null;
        }
    }

    String readStickySnapshotJson() {
        try {
            Intent sticky = activity.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            Reading reading = readBattery(sticky);
            return reading != null ? buildBatterySnapshotJson(reading) : "";
        } catch (Exception ignored) {
            return "";
        }
    }

    static void forcePushStickySnapshot(Context context) {
        if (context instanceof MainActivity) {
            ((MainActivity) context).batteryTelemetry().dispatchBatteryIntentToWebView(null);
        }
    }

    void dispatchBatteryIntentToWebView(Intent batteryIntent) {
        WebView webView = activity.webView();
        if (webView == null) return;
        Intent resolved = batteryIntent != null
                ? batteryIntent
                : activity.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        Reading reading = readBattery(resolved);
        if (reading == null) return;

        long nowMs = SystemClock.elapsedRealtime();
        String fastKey = reading.pct + ":" + reading.charging + ":" + reading.thermalGuard + ":" + reading.fastCharging;
        if (batteryIntent != null && fastKey.equals(lastDispatchedBatteryKey)
                && (!reading.charging || nowMs - lastBatteryDispatchMs < 30_000L)) {
            return;
        }

        String json = buildBatterySnapshotJson(reading);
        lastDispatchedBatteryKey = fastKey;
        lastBatteryDispatchMs = nowMs;

        String js = "window.__dayRhythmNativeBattery=" + json + ";"
                + "window.dispatchEvent(new CustomEvent('dayrhythm:native-battery',{detail:window.__dayRhythmNativeBattery}));";
        webView.evaluateJavascript(js, null);
    }

    private static final class Reading {
        final int pct;
        final boolean charging;
        final Double temperatureC;
        final Double currentMa;
        final boolean fastCharging;
        final boolean thermalGuard;

        Reading(int pct, boolean charging, Double temperatureC, Double currentMa) {
            this.pct = pct;
            this.charging = charging;
            this.temperatureC = temperatureC;
            this.currentMa = currentMa;
            fastCharging = charging && currentMa != null && currentMa >= FAST_CHARGING_CURRENT_MA;
            thermalGuard = charging && temperatureC != null && temperatureC > 41.0;
        }
    }
}
