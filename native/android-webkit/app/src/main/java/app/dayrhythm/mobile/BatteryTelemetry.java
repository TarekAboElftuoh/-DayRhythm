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
    private static long chargeStartMs;
    private static int chargeStartPct;
    private static int lastEtaLevel = -1;
    private static int lastEtaLimit;
    private static boolean lastEtaCharging;
    private static Integer lastEtaMinutes;

    private final MainActivity activity;
    private String lastDispatchedBatteryKey = "";
    private long lastBatteryDispatchMs = 0L;

    BatteryTelemetry(MainActivity activity) {
        this.activity = activity;
    }

    private static long readOsRemainingMs(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return -1L;
        try {
            BatteryManager manager = context.getSystemService(BatteryManager.class);
            return manager != null ? manager.computeChargeTimeRemaining() : -1L;
        } catch (RuntimeException ignored) {
            return -1L;
        }
    }

    static Integer estimateChargeEtaMinutes(int levelPct, int chargeLimitPct, long osRemainingMs,
                                            double observedPctPerMinute) {
        if (levelPct >= chargeLimitPct) return 0;
        if (osRemainingMs > 0L) {
            double remainingMin = osRemainingMs / 60_000.0;
            if (chargeLimitPct < 100) {
                remainingMin = remainingMin * (chargeLimitPct - levelPct) / (100.0 - levelPct);
            }
            return Math.max(1, (int) Math.round(remainingMin));
        }
        if (observedPctPerMinute <= 0.0) return null;
        return Math.max(1, (int) Math.ceil((chargeLimitPct - levelPct) / observedPctPerMinute));
    }

    // Share the charging session and the displayed ETA with the background monitor.
    static synchronized Integer readChargeEtaMinutes(Context context, int pct, boolean charging, int limit) {
        long nowMs = SystemClock.elapsedRealtime();
        if (charging && (!lastEtaCharging || pct < lastEtaLevel)) {
            chargeStartMs = nowMs;
            chargeStartPct = pct;
        }
        long elapsedMs = nowMs - chargeStartMs;
        double observed = charging && pct > chargeStartPct && elapsedMs >= 30_000L
                ? (pct - chargeStartPct) / (elapsedMs / 60_000.0) : 0.0;
        long osRemainingMs = charging && pct < limit ? readOsRemainingMs(context) : -1L;
        Integer eta = charging || pct >= limit ? estimateChargeEtaMinutes(pct, limit, osRemainingMs, observed) : null;

        if (pct != lastEtaLevel || limit != lastEtaLimit || charging != lastEtaCharging
                || etaChangedByAtLeastTwoMinutes(lastEtaMinutes, eta)) {
            lastEtaLevel = pct;
            lastEtaLimit = limit;
            lastEtaCharging = charging;
            lastEtaMinutes = eta;
        }
        return lastEtaMinutes;
    }

    private static boolean etaChangedByAtLeastTwoMinutes(Integer previous, Integer current) {
        if (previous == null || current == null) return previous != current;
        return Math.abs(previous - current) >= 2;
    }

    private String buildBatterySnapshotJson(Reading reading) {
        String model = (Build.MODEL != null && !Build.MODEL.trim().isEmpty())
                ? Build.MODEL.replace("\\", "").replace("'", "").replace("\"", "")
                : "OnePlus 12R";
        return "{\"levelPct\":" + reading.pct
                + ",\"charging\":" + reading.charging
                + ",\"temperatureC\":" + reading.temperatureC
                + ",\"currentMa\":" + reading.currentMa
                + ",\"fastCharging\":" + reading.fastCharging
                + ",\"thermalGuard\":" + reading.thermalGuard
                + ",\"chargeTimeRemainingMin\":" + reading.etaMinutes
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

    static boolean isCharging(Intent intent) {
        int status = intent.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
        return intent.getIntExtra(BatteryManager.EXTRA_PLUGGED, 0) != 0
                && (status == BatteryManager.BATTERY_STATUS_CHARGING || status == BatteryManager.BATTERY_STATUS_FULL);
    }

    private Reading readBattery(Intent intent) {
        if (intent == null) return null;
        int pct = readCapacityPercent(activity, intent);
        if (pct < 0) return null;
        boolean charging = isCharging(intent);
        int limit = BatteryChargeMonitor.readChargeLimitPct(activity);
        int temperature = intent.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Integer.MIN_VALUE);
        Double temperatureC = temperature == Integer.MIN_VALUE ? null : temperature / 10.0;
        Integer eta = readChargeEtaMinutes(activity, pct, charging, limit);
        return new Reading(pct, charging, temperatureC, readCurrentMa(), eta);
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
        String fastKey = reading.pct + ":" + reading.charging + ":" + reading.thermalGuard + ":"
                + reading.fastCharging + ":" + reading.etaMinutes;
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
        final Integer etaMinutes;
        final boolean fastCharging;
        final boolean thermalGuard;

        Reading(int pct, boolean charging, Double temperatureC, Double currentMa, Integer etaMinutes) {
            this.pct = pct;
            this.charging = charging;
            this.temperatureC = temperatureC;
            this.currentMa = currentMa;
            this.etaMinutes = etaMinutes;
            fastCharging = charging && currentMa != null && currentMa >= FAST_CHARGING_CURRENT_MA;
            thermalGuard = charging && temperatureC != null && temperatureC > 41.0;
        }
    }
}
