package app.dayrhythm.mobile;

import android.content.ContentResolver;
import android.content.Context;
import android.content.SharedPreferences;
import android.provider.Settings;

/** Secure display settings behind the shield: snapshots the user's values, applies a stage, restores them. */
final class ScreenShieldCompositor {
    private static final String KEY_DIRTY = "compositor_dirty";
    private static final String KEY_SNAPSHOT = "compositor_snapshot";
    private static final String SAVED_SECURE = "saved_secure_";
    private static final String SAVED_SYSTEM = "saved_system_";
    private static final String OPLUS_EYE_PROTECT = "oplus_customize_eye_protect_enable";
    private static final String EXTRA_DIM_LEVEL = "40";
    /** Restore order: switches first, then their values. */
    private static final String[] SECURE_KEYS = {
            "night_display_activated",
            "night_display_auto_mode",
            "accessibility_display_daltonizer_enabled",
            "reduce_bright_colors_activated",
            "night_display_color_temperature",
            "accessibility_display_daltonizer",
            "reduce_bright_colors_level",
    };

    private ScreenShieldCompositor() {
    }

    static void apply(Context context, SharedPreferences prefs, int kelvin, boolean grayscale, boolean extraDim) {
        if (!prefs.getBoolean(KEY_DIRTY, false)) snapshot(context, prefs);
        putSecure(context, "night_display_auto_mode", "0");
        putSecure(context, "night_display_color_temperature", String.valueOf(kelvin));
        putSecure(context, "night_display_activated", "1");
        setOplusEyeProtect(context, "1");
        putSecure(context, "accessibility_display_daltonizer", "0"); // 0 = monochromacy
        putSecure(context, "accessibility_display_daltonizer_enabled", grayscale ? "1" : "0");
        putSecure(context, "reduce_bright_colors_level", EXTRA_DIM_LEVEL);
        putSecure(context, "reduce_bright_colors_activated", extraDim ? "1" : "0");
    }

    /** Touches only what the shield turned on, never the user's own night light in daytime. */
    static void restore(Context context, SharedPreferences prefs) {
        if (!prefs.getBoolean(KEY_DIRTY, false)) return;
        ContentResolver resolver = context.getContentResolver();
        SharedPreferences.Editor editor = prefs.edit();
        // A null value unsets the key: it was absent, unreadable, or the shield predates snapshots.
        for (String key : SECURE_KEYS) {
            putSecure(context, key, prefs.getString(SAVED_SECURE + key, null));
            editor.remove(SAVED_SECURE + key);
        }
        if (prefs.getBoolean(KEY_SNAPSHOT, false)) {
            String system = prefs.getString(SAVED_SYSTEM + OPLUS_EYE_PROTECT, null);
            String secure = prefs.getString(SAVED_SECURE + OPLUS_EYE_PROTECT, null);
            try {
                if (system != null) Settings.System.putString(resolver, OPLUS_EYE_PROTECT, system);
            } catch (SecurityException | IllegalArgumentException ignored) {
            }
            if (secure != null) putSecure(context, OPLUS_EYE_PROTECT, secure);
        } else {
            setOplusEyeProtect(context, "0");
        }
        editor.remove(SAVED_SYSTEM + OPLUS_EYE_PROTECT).remove(SAVED_SECURE + OPLUS_EYE_PROTECT)
                .remove(KEY_SNAPSHOT).remove(KEY_DIRTY).apply();
    }

    /** Committed before the first write so a killed process can still restore. */
    private static void snapshot(Context context, SharedPreferences prefs) {
        SharedPreferences.Editor editor = prefs.edit();
        for (String key : SECURE_KEYS) {
            editor.putString(SAVED_SECURE + key, readSecure(context, key));
        }
        editor.putString(SAVED_SECURE + OPLUS_EYE_PROTECT, readSecure(context, OPLUS_EYE_PROTECT));
        editor.putString(SAVED_SYSTEM + OPLUS_EYE_PROTECT, readSystem(context, OPLUS_EYE_PROTECT));
        editor.putBoolean(KEY_SNAPSHOT, true).putBoolean(KEY_DIRTY, true).commit();
    }

    private static String readSecure(Context context, String key) {
        try {
            return Settings.Secure.getString(context.getContentResolver(), key);
        } catch (SecurityException | IllegalArgumentException ignored) {
            return null;
        }
    }

    private static String readSystem(Context context, String key) {
        try {
            return Settings.System.getString(context.getContentResolver(), key);
        } catch (SecurityException | IllegalArgumentException ignored) {
            return null;
        }
    }

    private static void putSecure(Context context, String key, String value) {
        try {
            Settings.Secure.putString(context.getContentResolver(), key, value);
        } catch (SecurityException | IllegalArgumentException ignored) {
        }
    }

    /** OxygenOS 16 Eye Comfort switch; written only where the ROM already has the key. */
    private static void setOplusEyeProtect(Context context, String value) {
        try {
            if (readSystem(context, OPLUS_EYE_PROTECT) != null) {
                Settings.System.putString(context.getContentResolver(), OPLUS_EYE_PROTECT, value);
            }
        } catch (SecurityException | IllegalArgumentException ignored) {
        }
        if (readSecure(context, OPLUS_EYE_PROTECT) != null) putSecure(context, OPLUS_EYE_PROTECT, value);
    }
}
