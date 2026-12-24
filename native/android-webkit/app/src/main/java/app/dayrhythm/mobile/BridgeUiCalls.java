package app.dayrhythm.mobile;

import android.graphics.Color;
import android.view.View;
import android.webkit.WebView;

import org.json.JSONObject;

/** UI-side work behind {@link DayRhythmJsBridge}: theme chrome, location callbacks and ringer snapshot. */
final class BridgeUiCalls {
    private BridgeUiCalls() {
    }

    static void applyThemeChrome(MainActivity activity, boolean sun) {
        int c = sun ? Color.parseColor("#F3F1EC") : Color.BLACK;
        WebView webView = activity.webView();
        if (webView != null) {
            webView.setBackgroundColor(c);
            if (webView.getParent() instanceof View) ((View) webView.getParent()).setBackgroundColor(c);
        }
        activity.getWindow().setStatusBarColor(c);
        activity.getWindow().setNavigationBarColor(c);
        View dv = activity.getWindow().getDecorView();
        int f = dv.getSystemUiVisibility();
        int flags = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        dv.setSystemUiVisibility(sun ? f | flags : f & ~flags);
    }

    /** Runs a page callback, only while the app itself is the loaded page. */
    static void deliverToApp(MainActivity activity, String callback, String json) {
        activity.runOnUiThread(() -> activity.evaluateJavascriptInWebView("if (window.location.origin === "
                + JSONObject.quote("https://" + MainActivity.APP_HOST)
                + " && typeof window." + callback + " === 'function') window." + callback
                + "(" + JSONObject.quote(json) + ");"));
    }

    static void applyHighRefreshHint(MainActivity activity, boolean active) {
        float rate = active && MainActivity.activeInstance == activity && MainActivity.isInForeground ? 120f : 0f;
        android.view.WindowManager.LayoutParams attributes = activity.getWindow().getAttributes();
        if (attributes.preferredRefreshRate != rate) {
            attributes.preferredRefreshRate = rate;
            activity.getWindow().setAttributes(attributes);
        }
    }

    static void dispatchRingerModeToWebView(MainActivity activity) {
        WebView webView = activity.webView();
        if (webView == null) return;
        String json = BridgeUiCalls.ringerModeSnapshotJson(activity);
        if (json.isEmpty()) return;
        webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('dayrhythm:native-ringer-mode',{detail:" + json + "}));",
                null);
    }

    static String ringerModeSnapshotJson(MainActivity activity) {
        String mode = SilencePolicy.readHardwareSliderMode(activity);
        return mode.isEmpty() ? "" : "{\"mode\":" + JSONObject.quote(mode) + ",\"source\":\"hardware_slider\"}";
    }
}
