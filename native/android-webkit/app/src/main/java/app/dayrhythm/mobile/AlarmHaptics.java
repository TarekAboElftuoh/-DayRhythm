package app.dayrhythm.mobile;

import static android.os.VibrationEffect.Composition.PRIMITIVE_CLICK;
import static android.os.VibrationEffect.Composition.PRIMITIVE_LOW_TICK;
import static android.os.VibrationEffect.Composition.PRIMITIVE_QUICK_RISE;
import static android.os.VibrationEffect.Composition.PRIMITIVE_SLOW_RISE;
import static android.os.VibrationEffect.Composition.PRIMITIVE_THUD;
import static android.os.VibrationEffect.Composition.PRIMITIVE_TICK;

import android.content.Context;
import android.os.Build;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;

import androidx.annotation.RequiresApi;

/** Alarm vibration: X-Axis composition primitives per sound family (API 30+), waveform fallback. */
final class AlarmHaptics {
    private AlarmHaptics() {
    }

    private static final String TAG = "DRAlarmHaptics";

    static void vibrate(Context context, String family) {
        if (context == null) return;
        // Never vibrate if MainActivity is in foreground and user is looking at the screen.
        // Bedtime has no sound, so its vibration stays.
        if (MainActivity.isInForeground && !"sleep".equals(family)) return;
        try {
            Vibrator vib = (Vibrator) context.getSystemService(Context.VIBRATOR_SERVICE);
            if (vib == null || !vib.hasVibrator()) return;
            VibrationEffect fx = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R ? composition(vib, family) : null;
            vib.vibrate(fx != null ? fx : VibrationEffect.createWaveform(AlarmAudioEngine.VIBRATION_PATTERN, -1),
                    new android.media.AudioAttributes.Builder().setUsage(android.media.AudioAttributes.USAGE_ALARM).build());
        } catch (Exception e) {
            Log.w(TAG, "vibrate failed for " + family, e);
        }
    }

    /** null when the family has no tailored pattern or the motor lacks one of its primitives. */
    @RequiresApi(Build.VERSION_CODES.R)
    private static VibrationEffect composition(Vibrator vib, String family) {
        int[][] steps = steps(family); // {primitive, delayBeforeMs, scale%}
        if (steps == null) return null;
        int[] prims = new int[steps.length];
        VibrationEffect.Composition c = VibrationEffect.startComposition();
        for (int i = 0; i < steps.length; i++) {
            prims[i] = steps[i][0];
            c.addPrimitive(steps[i][0], steps[i][2] / 100f, steps[i][1]);
        }
        return vib.areAllPrimitivesSupported(prims) ? c.compose() : null;
    }

    private static int[][] steps(String family) {
        boolean s = Build.VERSION.SDK_INT >= Build.VERSION_CODES.S; // THUD / LOW_TICK arrived in API 31
        int thud = s ? PRIMITIVE_THUD : PRIMITIVE_CLICK;
        int lowTick = s ? PRIMITIVE_LOW_TICK : PRIMITIVE_TICK;
        switch (String.valueOf(family)) {
            case "water":
                return new int[][]{{PRIMITIVE_TICK, 0, 60}, {PRIMITIVE_QUICK_RISE, 60, 80}};
            case "habit_done":
            case "charge":
                return new int[][]{{PRIMITIVE_CLICK, 0, 80}, {PRIMITIVE_TICK, 45, 60}};
            case "medication":
                return new int[][]{{PRIMITIVE_CLICK, 0, 100}, {PRIMITIVE_CLICK, 200, 100}};
            case "prayer":
                return new int[][]{{thud, 0, 45}};
            case "sunrise":
            case "noon_sun":
            case "sunset":
                return new int[][]{{PRIMITIVE_SLOW_RISE, 0, 70}};
            case "wake":
            case "movement":
                return new int[][]{{lowTick, 0, 35}, {lowTick, 140, 65}, {PRIMITIVE_CLICK, 140, 100}};
            case "urgent":
            case "meeting":
                return new int[][]{{PRIMITIVE_CLICK, 0, 100}, {thud, 80, 100}};
            default:
                return null;
        }
    }
}
