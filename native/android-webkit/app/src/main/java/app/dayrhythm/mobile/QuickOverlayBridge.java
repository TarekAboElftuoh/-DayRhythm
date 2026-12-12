package app.dayrhythm.mobile;

import android.content.Intent;
import android.view.HapticFeedbackConstants;
import android.webkit.JavascriptInterface;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * window.DayRhythmQuick. The first name of each pair is the one src/overlay/quickBridge.ts calls;
 * the second is a native-spec alias. Calls arrive on a WebView thread, not the UI thread.
 */
final class QuickOverlayBridge {
    private final QuickOverlayActivity activity;

    QuickOverlayBridge(QuickOverlayActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public String getSnapshotJson() {
        JSONObject snap = WidgetStore.snapshot(activity);
        if (snap == null) return "";
        try {
            snap.put("theme", WidgetStore.isSun(snap) ? "sun" : "dark");
        } catch (JSONException ignored) {
        }
        return snap.toString();
    }

    @JavascriptInterface
    public String getSnapshot() {
        return getSnapshotJson();
    }

    @JavascriptInterface
    public boolean enqueueAction(String actionJson) {
        return QuickActions.fromOverlay(activity, actionJson);
    }

    @JavascriptInterface
    public boolean addTask(String title) {
        return WidgetStore.enqueueAddTask(activity, title);
    }

    @JavascriptInterface
    public boolean enqueueAddTask(String title) {
        return addTask(title);
    }

    @JavascriptInterface
    public void startVoiceInput(String lang) {
        activity.runOnUiThread(() -> activity.startVoice(lang));
    }

    @JavascriptInterface
    public void startVoice() {
        startVoiceInput(null);
    }

    @JavascriptInterface
    public void dismiss() {
        activity.runOnUiThread(activity::dismiss);
    }

    @JavascriptInterface
    public void openMainApp(String route) {
        activity.runOnUiThread(() -> {
            Intent intent = new Intent(activity, MainActivity.class)
                    .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            if (route != null) intent.putExtra(MainActivity.EXTRA_WIDGET_ACTION, route);
            activity.startActivity(intent);
            activity.dismiss();
        });
    }

    @JavascriptInterface
    public void openInApp(String action) {
        openMainApp(action);
    }

    @JavascriptInterface
    public void triggerHaptic(String kind) {
        int effect = "click".equals(kind)
                ? HapticFeedbackConstants.CONTEXT_CLICK : HapticFeedbackConstants.CLOCK_TICK;
        activity.runOnUiThread(() -> activity.getWindow().getDecorView().performHapticFeedback(effect));
    }
}
