package app.dayrhythm.mobile;

import android.content.Context;
import android.os.Build;
import android.view.View;

/** Web-triggered haptics. Call on the UI thread. */
final class HapticPlayer {
    private final MainActivity activity;

    HapticPlayer(MainActivity activity) {
        this.activity = activity;
    }

    @android.annotation.SuppressLint("NewApi")
    void playHaptic(String type) {
        final String kind = type == null ? "tick" : type;
        try {
            int viewConstant;
            if ("click".equals(kind)) {
                viewConstant = android.view.HapticFeedbackConstants.CONTEXT_CLICK;
            } else if ("heavy".equals(kind)) {
                viewConstant = android.view.HapticFeedbackConstants.LONG_PRESS;
            } else {
                viewConstant = Build.VERSION.SDK_INT >= 34
                        ? android.view.HapticFeedbackConstants.SEGMENT_FREQUENT_TICK
                        : android.view.HapticFeedbackConstants.CLOCK_TICK;
            }
            View target = activity.webView() != null ? activity.webView() : activity.getWindow().getDecorView();
            if (target.performHapticFeedback(viewConstant)) {
                return;
            }
        } catch (Exception ignored) {
        }
        try {
            android.os.Vibrator vibrator;
            if (Build.VERSION.SDK_INT >= 31) {
                android.os.VibratorManager vm = (android.os.VibratorManager)
                        activity.getSystemService(Context.VIBRATOR_MANAGER_SERVICE);
                vibrator = vm != null ? vm.getDefaultVibrator() : null;
            } else {
                vibrator = (android.os.Vibrator) activity.getSystemService(Context.VIBRATOR_SERVICE);
            }
            if (vibrator == null || !vibrator.hasVibrator()) {
                return;
            }
            if (Build.VERSION.SDK_INT < 29) {
                vibrator.vibrate(8);
                return;
            }
            int effectId = "click".equals(kind)
                    ? android.os.VibrationEffect.EFFECT_CLICK
                    : "heavy".equals(kind)
                            ? android.os.VibrationEffect.EFFECT_HEAVY_CLICK
                            : android.os.VibrationEffect.EFFECT_TICK;
            android.os.VibrationEffect effect = android.os.VibrationEffect.createPredefined(effectId);
            if (Build.VERSION.SDK_INT >= 33) {
                android.os.VibrationAttributes attrs = new android.os.VibrationAttributes.Builder()
                        .setUsage(android.os.VibrationAttributes.USAGE_TOUCH)
                        .build();
                vibrator.vibrate(effect, attrs);
            } else {
                vibrator.vibrate(effect);
            }
        } catch (Exception ignored) {
        }
    }
}
