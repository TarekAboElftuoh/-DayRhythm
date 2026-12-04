package app.dayrhythm.mobile;

import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.os.BatteryManager;
import android.os.Build;
import android.webkit.WebView;

/** Live battery telemetry pushed to (and pulled by) the web page. */
final class BatteryTelemetry {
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

    private String buildBatterySnapshotJson(Intent batteryIntent) {
        if (batteryIntent == null) return "";
        int level = batteryIntent.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = batteryIntent.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        int status = batteryIntent.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
        if (level < 0 || scale <= 0) return "";
        int pct = Math.max(0, Math.min(100, Math.round((level * 100f) / scale)));
        boolean charging = status == BatteryManager.BATTERY_STATUS_CHARGING
                || status == BatteryManager.BATTERY_STATUS_FULL;
        int etaMin = computeChargeTimeRemainingMinutes(charging, pct);
        String model = (Build.MODEL != null && !Build.MODEL.trim().isEmpty())
                ? Build.MODEL.replace("\\", "").replace("'", "").replace("\"", "")
                : "OnePlus 12R";
        return "{\"levelPct\":" + pct
                + ",\"charging\":" + (charging ? "true" : "false")
                + ",\"chargeTimeRemainingMin\":" + etaMin
                + ",\"deviceLabel\":\"" + model + "\"}";
    }

    String readStickySnapshotJson() {
        try {
            Intent sticky = activity.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
            return buildBatterySnapshotJson(sticky);
        } catch (Exception ignored) {
            return "";
        }
    }

    void dispatchBatteryIntentToWebView(Intent batteryIntent) {
        WebView webView = activity.webView();
        if (webView == null) return;
        Intent resolved = batteryIntent != null
                ? batteryIntent
                : activity.registerReceiver(null, new IntentFilter(Intent.ACTION_BATTERY_CHANGED));
        if (resolved == null) return;

        int level = resolved.getIntExtra(BatteryManager.EXTRA_LEVEL, -1);
        int scale = resolved.getIntExtra(BatteryManager.EXTRA_SCALE, 100);
        int status = resolved.getIntExtra(BatteryManager.EXTRA_STATUS, -1);
        if (level < 0 || scale <= 0) return;

        int pct = Math.max(0, Math.min(100, Math.round((level * 100f) / scale)));
        boolean charging = status == BatteryManager.BATTERY_STATUS_CHARGING
                || status == BatteryManager.BATTERY_STATUS_FULL;

        // Deduplicate noisy SuperVOOC / voltage / temp ACTION_BATTERY_CHANGED broadcasts on UI thread
        long nowMs = System.currentTimeMillis();
        String fastKey = pct + ":" + (charging ? 1 : 0);
        if (batteryIntent != null && fastKey.equals(lastDispatchedBatteryKey)
                && (!charging || nowMs - lastBatteryDispatchMs < 30_000L)) {
            return;
        }

        String json = buildBatterySnapshotJson(resolved);
        if (json.isEmpty()) return;
        lastDispatchedBatteryKey = fastKey;
        lastBatteryDispatchMs = nowMs;

        String js = "window.__dayRhythmNativeBattery=" + json + ";"
                + "window.dispatchEvent(new CustomEvent('dayrhythm:native-battery',{detail:window.__dayRhythmNativeBattery}));";
        webView.evaluateJavascript(js, null);
    }
}
