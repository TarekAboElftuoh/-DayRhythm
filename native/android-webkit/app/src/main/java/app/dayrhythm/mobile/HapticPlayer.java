package app.dayrhythm.mobile;

import android.app.Activity;
import android.content.Context;
import android.media.AudioAttributes;
import android.os.Build;
import android.os.SystemClock;
import android.os.VibrationAttributes;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;
import android.view.HapticFeedbackConstants;
import android.view.View;

import java.util.function.Supplier;

/** Touch haptics for the app, the overlay and widgets. playHaptic runs on the UI thread. */
final class HapticPlayer {
    private static final long TICK_INTERVAL_MS = 30L;
    private final Activity activity;
    private final Supplier<View> webView;
    private long lastTickMs = -TICK_INTERVAL_MS;

    HapticPlayer(Activity activity, Supplier<View> webView) {
        this.activity = activity;
        this.webView = webView;
    }

    @android.annotation.SuppressLint("NewApi")
    void playHaptic(String type) {
        boolean click = "click".equals(type) || "snap".equals(type);
        boolean thud = "thud".equals(type) || "blocked".equals(type) || "heavy".equals(type);
        if (!click && !thud) {
            long now = SystemClock.uptimeMillis();
            if (now - lastTickMs < TICK_INTERVAL_MS) return;
            lastTickMs = now;
        }

        if (Build.VERSION.SDK_INT >= 30 && playComposition(click, thud)) return;
        try {
            int viewConstant;
            if (click) {
                viewConstant = HapticFeedbackConstants.CONTEXT_CLICK;
            } else if (thud) {
                viewConstant = HapticFeedbackConstants.LONG_PRESS;
            } else {
                viewConstant = Build.VERSION.SDK_INT >= 34
                        ? HapticFeedbackConstants.SEGMENT_FREQUENT_TICK
                        : HapticFeedbackConstants.CLOCK_TICK;
            }
            View web = webView.get();
            View target = web != null ? web : activity.getWindow().getDecorView();
            if (target.performHapticFeedback(viewConstant)) {
                return;
            }
        } catch (Exception ignored) {
        }
        try {
            Vibrator vibrator = getVibrator(activity);
            if (vibrator == null || !vibrator.hasVibrator()) {
                return;
            }
            if (Build.VERSION.SDK_INT < 29) {
                vibrator.vibrate(8);
                return;
            }
            int effectId = click ? VibrationEffect.EFFECT_CLICK
                    : thud ? VibrationEffect.EFFECT_HEAVY_CLICK : VibrationEffect.EFFECT_TICK;
            vibrateTouch(vibrator, VibrationEffect.createPredefined(effectId));
        } catch (Exception ignored) {
        }
    }

    @android.annotation.TargetApi(30)
    private boolean playComposition(boolean click, boolean thud) {
        // LOW_TICK and THUD were added in API 31.
        if (Build.VERSION.SDK_INT == 30 && thud) return false;
        int primitive = click ? VibrationEffect.Composition.PRIMITIVE_CLICK
                : thud ? VibrationEffect.Composition.PRIMITIVE_THUD
                : Build.VERSION.SDK_INT >= 31 ? VibrationEffect.Composition.PRIMITIVE_LOW_TICK
                : VibrationEffect.Composition.PRIMITIVE_TICK;
        try {
            Vibrator vibrator = getVibrator(activity);
            if (vibrator != null && vibrator.hasVibrator() && vibrator.areAllPrimitivesSupported(primitive)) {
                vibrateTouch(vibrator, VibrationEffect.startComposition().addPrimitive(primitive).compose());
                return true;
            }
        } catch (RuntimeException ignored) {
        }
        return false;
    }

    static Vibrator getVibrator(Context context) {
        if (Build.VERSION.SDK_INT >= 31) {
            VibratorManager manager = context.getSystemService(VibratorManager.class);
            if (manager != null) return manager.getDefaultVibrator();
        }
        return (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
    }

    @android.annotation.TargetApi(26)
    static void vibrateTouch(Vibrator vibrator, VibrationEffect effect) {
        if (Build.VERSION.SDK_INT >= 33) {
            VibrationAttributes attrs = new VibrationAttributes.Builder()
                    .setUsage(VibrationAttributes.USAGE_TOUCH)
                    .build();
            vibrator.vibrate(effect, attrs);
        } else {
            vibrator.vibrate(effect, new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION).build());
        }
    }
}
