package app.dayrhythm.mobile;

import android.Manifest;
import android.content.ContentResolver;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.PixelFormat;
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
    private static final String KEY_COMPOSITOR_DIRTY = "compositor_dirty";
    private static final String KEY_SAVED_BRIGHTNESS = "saved_brightness";
    private static final String KEY_SAVED_BRIGHTNESS_MODE = "saved_brightness_mode";
    private static final String OPLUS_EYE_PROTECT = "oplus_customize_eye_protect_enable";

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
        if (!signature.equals(prefs.getString(KEY_SIGNATURE, ""))) {
            if (secure) {
                if (stage > 0) {
                    prefs.edit().putBoolean(KEY_COMPOSITOR_DIRTY, true).apply();
                    applyCompositor(app, kelvin, grayscale, extraDim);
                } else if (prefs.getBoolean(KEY_COMPOSITOR_DIRTY, false)) {
                    // Reset only what the shield turned on, never the user's own night light in daytime.
                    resetCompositor(app);
                    prefs.edit().remove(KEY_COMPOSITOR_DIRTY).apply();
                }
            }
            if (write) {
                if (stage > 0) dim(app, prefs, brightnessPct);
                else restoreBrightness(app, prefs);
            }
            prefs.edit().putString(KEY_SIGNATURE, signature).putInt(KEY_ACTIVE_STAGE, stage).apply();
        }
        // The overlay dies with the process, so it is re-checked even when the signature is unchanged.
        syncOverlay(app, secure ? 0 : stage, extraDim);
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

    private static void applyCompositor(Context context, int kelvin, boolean grayscale, boolean extraDim) {
        putSecure(context, "night_display_auto_mode", "0");
        putSecure(context, "night_display_color_temperature", String.valueOf(kelvin));
        putSecure(context, "night_display_activated", "1");
        setOplusEyeProtect(context, 1);
        putSecure(context, "accessibility_display_daltonizer", "0"); // 0 = monochromacy
        putSecure(context, "accessibility_display_daltonizer_enabled", grayscale ? "1" : "0");
        putSecure(context, "reduce_bright_colors_level", "70");
        putSecure(context, "reduce_bright_colors_activated", extraDim ? "1" : "0");
    }

    private static void resetCompositor(Context context) {
        putSecure(context, "night_display_activated", "0");
        putSecure(context, "night_display_auto_mode", "0");
        setOplusEyeProtect(context, 0);
        putSecure(context, "accessibility_display_daltonizer_enabled", "0");
        putSecure(context, "reduce_bright_colors_activated", "0");
        // Value keys go back to "unset": a literal 0 means warmest tint, grayscale and no dimming strength.
        putSecure(context, "night_display_color_temperature", null);
        putSecure(context, "accessibility_display_daltonizer", null);
        putSecure(context, "reduce_bright_colors_level", null);
    }

    private static void putSecure(Context context, String key, String value) {
        try {
            Settings.Secure.putString(context.getContentResolver(), key, value);
        } catch (SecurityException | IllegalArgumentException ignored) {
        }
    }

    /** OxygenOS 16 Eye Comfort switch; written only where the ROM already has the key. */
    private static void setOplusEyeProtect(Context context, int value) {
        ContentResolver resolver = context.getContentResolver();
        try {
            if (Settings.System.getString(resolver, OPLUS_EYE_PROTECT) != null) {
                Settings.System.putInt(resolver, OPLUS_EYE_PROTECT, value);
            }
        } catch (SecurityException | IllegalArgumentException ignored) {
        }
        try {
            if (Settings.Secure.getString(resolver, OPLUS_EYE_PROTECT) != null) {
                Settings.Secure.putInt(resolver, OPLUS_EYE_PROTECT, value);
            }
        } catch (SecurityException | IllegalArgumentException ignored) {
        }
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
            // shortcut: assumes the 0..255 scale, check on the 12R that 10% is not too dark or too bright.
            int level = Math.max(1, Math.min(255, Math.round(brightnessPct * 255 / 100f)));
            Settings.System.putInt(resolver, Settings.System.SCREEN_BRIGHTNESS_MODE,
                    Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL);
            Settings.System.putInt(resolver, Settings.System.SCREEN_BRIGHTNESS, level);
        } catch (Settings.SettingNotFoundException | SecurityException | IllegalArgumentException ignored) {
        }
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
    private static void syncOverlay(Context app, int stage, boolean extraDim) {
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
                params.alpha = extraDim ? 0.45f : stage >= 2 ? 0.22f : 0.12f;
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
