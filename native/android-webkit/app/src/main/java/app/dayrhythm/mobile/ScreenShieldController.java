package app.dayrhythm.mobile;

import android.Manifest;
import android.content.ContentResolver;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.res.Resources;
import android.graphics.PixelFormat;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.view.View;
import android.view.WindowManager;

import org.json.JSONException;
import org.json.JSONObject;

/**
 * Applies one Pre-Sleep Screen Shield stage. With WRITE_SECURE_SETTINGS the system compositor does the work
 * (AMOLED black stays black); without it a faint non-touchable amber overlay stands in.
 */
final class ScreenShieldController {
    static final String PREFS = "dayrhythm_screen_shield";
    private static final String KEY_ACTIVE_STAGE = "active_stage";
    private static final String KEY_SIGNATURE = "applied_signature";
    private static final String KEY_SAVED_BRIGHTNESS = "saved_brightness";
    private static final String KEY_SAVED_BRIGHTNESS_MODE = "saved_brightness_mode";
    private static final String KEY_MAX_BRIGHTNESS = "max_brightness";
    private static final String KEY_DARK_ROOM = "dark_room";
    private static final float DARK_ROOM_DIM = 0.6f;
    private static final int MIN_BRIGHTNESS_PCT = 15;
    private static final int EXTRA_DIM_BRIGHTNESS_PCT = 25;

    /** Touched on the main thread only. */
    private static View overlay;

    private ScreenShieldController() {
    }

    static boolean hasSecureSettings(Context context) {
        return context.checkSelfPermission(Manifest.permission.WRITE_SECURE_SETTINGS)
                == PackageManager.PERMISSION_GRANTED;
    }

    static boolean hasWriteSettings(Context context) {
        return Settings.System.canWrite(context);
    }

    static boolean hasOverlayPermission(Context context) {
        return Settings.canDrawOverlays(context);
    }

    static synchronized void applyStage(Context context, int stage, int kelvin, int brightnessPct,
                                        boolean grayscale, boolean extraDim) {
        Context app = context.getApplicationContext();
        SharedPreferences prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        boolean secure = hasSecureSettings(app);
        boolean write = hasWriteSettings(app);
        // Every app resume re-syncs; rewriting an unchanged stage would undo the user's manual adjustments.
        String signature = stage + "|" + kelvin + "|" + brightnessPct + "|" + grayscale + "|" + extraDim
                + "|" + secure + "|" + write;
        boolean transition = !signature.equals(prefs.getString(KEY_SIGNATURE, ""));
        if (transition) {
            if (secure) {
                if (stage > 0) ScreenShieldCompositor.apply(app, prefs, kelvin, grayscale, extraDim);
                else ScreenShieldCompositor.restore(app, prefs);
            }
            if (write) {
                // Extra Dim already darkens the picture, so the backlight stays higher under it.
                if (stage > 0) dim(app, prefs, extraDim ? Math.max(brightnessPct, EXTRA_DIM_BRIGHTNESS_PCT) : brightnessPct);
                else restoreBrightness(app, prefs);
            }
            prefs.edit().putString(KEY_SIGNATURE, signature).putInt(KEY_ACTIVE_STAGE, stage)
                    .putBoolean(KEY_DARK_ROOM, false).apply();
        }
        // The overlay dies with the process, so it is re-checked even when the signature is unchanged.
        // WRITE_SETTINGS can dim the backlight but cannot supply the compositor's warm tint.
        syncOverlay(app, secure ? 0 : stage, extraDim, prefs.getBoolean(KEY_DARK_ROOM, false));
        // The light is read once per stage change, never on a plain re-sync.
        if (transition && stage > 0) {
            int level = extraDim ? Math.max(brightnessPct, EXTRA_DIM_BRIGHTNESS_PCT) : brightnessPct;
            AmbientLight.sample(app, lux -> {
                if (lux < AmbientLight.DARK_LUX) darken(app, signature, level, secure ? 0 : stage, extraDim);
            });
        }
    }

    /** Dims further for a dark room, unless the stage has moved on since the light was read. */
    private static synchronized void darken(Context app, String signature, int level, int overlayStage,
                                            boolean extraDim) {
        SharedPreferences prefs = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        if (!signature.equals(prefs.getString(KEY_SIGNATURE, ""))) return;
        prefs.edit().putBoolean(KEY_DARK_ROOM, true).apply();
        if (hasWriteSettings(app)) dim(app, prefs, Math.round(level * DARK_ROOM_DIM));
        syncOverlay(app, overlayStage, extraDim, true);
    }

    static String buildStatusJson(Context context) {
        JSONObject status = new JSONObject();
        try {
            status.put("hasSecureSettings", hasSecureSettings(context));
            status.put("hasWriteSettings", hasWriteSettings(context));
            status.put("hasOverlay", hasOverlayPermission(context));
            status.put("activeStage", context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
                    .getInt(KEY_ACTIVE_STAGE, 0));
        } catch (JSONException ignored) {
        }
        return status.toString();
    }

    private static void dim(Context context, SharedPreferences prefs, int brightnessPct) {
        ContentResolver resolver = context.getContentResolver();
        try {
            if (!prefs.contains(KEY_SAVED_BRIGHTNESS)) {
                prefs.edit()
                        .putInt(KEY_SAVED_BRIGHTNESS,
                                Settings.System.getInt(resolver, Settings.System.SCREEN_BRIGHTNESS))
                        .putInt(KEY_SAVED_BRIGHTNESS_MODE,
                                Settings.System.getInt(resolver, Settings.System.SCREEN_BRIGHTNESS_MODE))
                        .commit();
            }
            int saved = prefs.getInt(KEY_SAVED_BRIGHTNESS, 128);
            int max = resolveMaxBrightness(prefs, saved);
            int floor = Math.max(1, max * MIN_BRIGHTNESS_PCT / 100);
            // Never brighter than the user's own level, never under the floor unless they already were.
            int target = Math.round(max * brightnessPct / 100f);
            int level = saved <= floor ? saved : Math.min(saved, Math.max(floor, target));
            Settings.System.putInt(resolver, Settings.System.SCREEN_BRIGHTNESS_MODE,
                    Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL);
            Settings.System.putInt(resolver, Settings.System.SCREEN_BRIGHTNESS, level);
        } catch (Settings.SettingNotFoundException | SecurityException | IllegalArgumentException ignored) {
        }
    }

    private static int resolveMaxBrightness(SharedPreferences prefs, int savedBrightness) {
        int cachedMax = prefs.getInt(KEY_MAX_BRIGHTNESS, 0);
        int max = 255;
        Resources system = Resources.getSystem();
        int id = system.getIdentifier("config_screenBrightnessSettingMaximum", "integer", "android");
        try {
            if (id != 0) max = system.getInteger(id);
        } catch (Resources.NotFoundException ignored) {
        }
        if (max <= 255 && Build.VERSION.SDK_INT >= 34
                && ("OnePlus".equalsIgnoreCase(Build.BRAND)
                        || "OnePlus".equalsIgnoreCase(Build.MANUFACTURER))) {
            max = Math.max(max, 8191);
        }
        if (savedBrightness > max) {
            max = Math.max(max, savedBrightness);
            for (int ceiling : new int[] {1023, 4095, 8191}) {
                if (savedBrightness <= ceiling) {
                    max = Math.max(max, ceiling);
                    break;
                }
            }
        }
        max = Math.max(max, cachedMax);
        if (max > cachedMax) {
            prefs.edit().putInt(KEY_MAX_BRIGHTNESS, max).apply();
        }
        return max;
    }

    private static void restoreBrightness(Context context, SharedPreferences prefs) {
        if (!prefs.contains(KEY_SAVED_BRIGHTNESS)) return;
        ContentResolver resolver = context.getContentResolver();
        try {
            Settings.System.putInt(resolver, Settings.System.SCREEN_BRIGHTNESS,
                    prefs.getInt(KEY_SAVED_BRIGHTNESS, 128));
            Settings.System.putInt(resolver, Settings.System.SCREEN_BRIGHTNESS_MODE,
                    prefs.getInt(KEY_SAVED_BRIGHTNESS_MODE, Settings.System.SCREEN_BRIGHTNESS_MODE_AUTOMATIC));
            prefs.edit().remove(KEY_SAVED_BRIGHTNESS).remove(KEY_SAVED_BRIGHTNESS_MODE).apply();
        } catch (SecurityException | IllegalArgumentException ignored) {
        }
    }

    // shortcut: the overlay lasts only while the process lives, grant WRITE_SECURE_SETTINGS for a durable shield.
    private static void syncOverlay(Context app, int stage, boolean extraDim, boolean darkRoom) {
        new Handler(Looper.getMainLooper()).post(() -> {
            WindowManager windows = (WindowManager) app.getSystemService(Context.WINDOW_SERVICE);
            if (windows == null) return;
            try {
                if (stage <= 0 || !hasOverlayPermission(app)) {
                    if (overlay != null) {
                        View old = overlay;
                        overlay = null;
                        windows.removeViewImmediate(old);
                    }
                    return;
                }
                WindowManager.LayoutParams params = new WindowManager.LayoutParams(
                        WindowManager.LayoutParams.MATCH_PARENT,
                        WindowManager.LayoutParams.MATCH_PARENT,
                        WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY,
                        WindowManager.LayoutParams.FLAG_NOT_TOUCHABLE
                                | WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                                | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
                        PixelFormat.TRANSLUCENT);
                // Must stay under Android 12's 0.8 limit or touches underneath get blocked.
                params.alpha = (extraDim ? 0.45f : stage >= 2 ? 0.22f : 0.12f) + (darkRoom ? 0.1f : 0f);
                boolean attached = overlay != null;
                if (!attached) overlay = new View(app);
                overlay.setBackgroundColor(extraDim ? 0xFF1A0A00 : 0xFFFF8A00);
                if (attached) windows.updateViewLayout(overlay, params);
                else windows.addView(overlay, params);
            } catch (RuntimeException ignored) {
                overlay = null;
            }
        });
    }
}
