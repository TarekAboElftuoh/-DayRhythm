package app.dayrhythm.mobile;

import android.os.Build;
import android.view.Display;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;

/**
 * Asks for the panel's top rate (120Hz on LTPO4) for as long as the app is on screen, and for nothing once it leaves.
 * It stays steady on purpose: raising and dropping it per gesture switches the panel mode in the middle of a touch.
 * Never uses preferredDisplayModeId, which also carries a resolution and can blank the screen.
 */
final class RefreshRateHint {
    private RefreshRateHint() {
    }

    static void apply(MainActivity activity, boolean foreground) {
        float rate = foreground ? highest(activity) : 0f;
        WindowManager.LayoutParams attributes = activity.getWindow().getAttributes();
        if (attributes.preferredRefreshRate != rate) {
            attributes.preferredRefreshRate = rate;
            activity.getWindow().setAttributes(attributes);
        }
        WebView webView = activity.webView();
        if (webView != null && Build.VERSION.SDK_INT >= 35) {
            webView.setRequestedFrameRate(foreground
                    ? View.REQUESTED_FRAME_RATE_CATEGORY_HIGH : View.REQUESTED_FRAME_RATE_CATEGORY_DEFAULT);
        }
    }

    private static float highest(MainActivity activity) {
        try {
            Display display = activity.getWindowManager().getDefaultDisplay();
            Display.Mode now = display.getMode();
            Display.Mode[] modes = display.getSupportedModes();
            float[][] rows = new float[modes.length][];
            for (int i = 0; i < modes.length; i++) {
                rows[i] = new float[]{modes[i].getPhysicalWidth(), modes[i].getPhysicalHeight(), modes[i].getRefreshRate()};
            }
            return highest(now.getPhysicalWidth(), now.getPhysicalHeight(), rows);
        } catch (RuntimeException unavailable) {
            return 0f;
        }
    }

    /** Rows are width, height, rate. Only the current resolution counts. 0 means no preference. */
    static float highest(int width, int height, float[][] modes) {
        float best = 0f;
        for (float[] mode : modes) {
            if (mode[0] == width && mode[1] == height && mode[2] > best) best = mode[2];
        }
        return best;
    }
}
