package app.dayrhythm.mobile;

import android.Manifest;
import android.app.Activity;
import android.content.ActivityNotFoundException;
import android.content.ContentResolver;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Build;
import android.provider.Settings;
import android.webkit.WebView;

import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;

import java.util.Collections;

final class HardwareChargeLimitBridge {
    private static final String[] LIMIT_KEYS = {
            "oplus_charging_limit", "battery_charging_limit", "charging_limit"
    };

    private enum Status {
        applied, available, needs_permission, unsupported
    }

    static void register(Activity activity, WebView webView) {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) return;
        HardwareChargeLimitBridge bridge = new HardwareChargeLimitBridge(activity);
        WebViewCompat.addWebMessageListener(webView, "DayRhythmChargeLimit",
                Collections.singleton("https://" + MainActivity.APP_HOST),
                (view, message, sourceOrigin, isMainFrame, reply) -> {
                    if (!isMainFrame) return;
                    String data = message.getData();
                    if ("open".equals(data)) {
                        bridge.openBatterySettings();
                        return;
                    }
                    if (data == null || !data.matches("(apply|status):[0-9]{2,3}")) return;
                    int percent = Integer.parseInt(data.substring(data.indexOf(':') + 1));
                    Status status = data.startsWith("apply:")
                            ? bridge.setHardwareChargeLimit(percent)
                            : bridge.getHardwareChargeLimitStatus(percent, false);
                    reply.postMessage("{\"percent\":" + percent + ",\"status\":\"" + status.name() + "\"}");
                });
    }

    private final Activity activity;
    private final ContentResolver resolver;

    private HardwareChargeLimitBridge(Activity activity) {
        this.activity = activity;
        this.resolver = activity.getContentResolver();
    }

    private Status setHardwareChargeLimit(int percent) {
        return getHardwareChargeLimitStatus(percent, true);
    }

    private Status getHardwareChargeLimitStatus(int percent, boolean write) {
        if (!supportsLimit(percent) || !("OnePlus".equalsIgnoreCase(Build.MANUFACTURER)
                || "OnePlus".equalsIgnoreCase(Build.BRAND))) return Status.unsupported;
        if (activity.checkSelfPermission(Manifest.permission.WRITE_SECURE_SETTINGS)
                != PackageManager.PERMISSION_GRANTED) return Status.needs_permission;

        // SettingsProvider can create unknown rows. Only use settings already present in the firmware.
        for (Namespace namespace : Namespace.values()) {
            for (String key : LIMIT_KEYS) {
                try {
                    int base = read(namespace, key);
                    if (supportsLimit(base)) {
                        if (base == percent) return Status.applied;
                        if (!write) return Status.available;
                        if (put(namespace, key, percent)) return Status.applied;
                    } else {
                        int toggle = read(namespace, key + "_enabled");
                        String toggleKey = toggle == 0 || toggle == 1 ? key + "_enabled" : key;
                        Status status = applyPair(namespace, toggleKey, key + "_level", percent, write);
                        if (status != Status.unsupported) return status;
                    }
                } catch (SecurityException | IllegalArgumentException ignored) {
                    // Some firmware exposes the key while blocking writes from third-party apps.
                }
            }
        }
        return Status.unsupported;
    }

    private Status applyPair(Namespace namespace, String toggleKey, String levelKey, int percent, boolean write) {
        int oldToggle = read(namespace, toggleKey);
        int oldLevel = read(namespace, levelKey);
        if ((oldToggle != 0 && oldToggle != 1) || !supportsLimit(oldLevel)) return Status.unsupported;
        int toggle = percent == 100 ? 0 : 1;
        if (oldToggle == toggle && (toggle == 0 || oldLevel == percent)) return Status.applied;
        if (!write) return Status.available;

        boolean changeLevel = toggle == 1 && oldLevel != percent;
        boolean applied = false;
        try {
            applied = (!changeLevel || put(namespace, levelKey, percent))
                    && (oldToggle == toggle || put(namespace, toggleKey, toggle));
            return applied ? Status.applied : Status.unsupported;
        } finally {
            if (!applied && changeLevel) {
                try {
                    if (read(namespace, levelKey) == percent) put(namespace, levelKey, oldLevel);
                } catch (SecurityException | IllegalArgumentException ignored) {
                    // Firmware may revoke access between the write and rollback.
                }
            }
        }
    }

    private enum Namespace { SECURE, SYSTEM }

    private int read(Namespace namespace, String key) {
        return namespace == Namespace.SECURE ? Settings.Secure.getInt(resolver, key, -1)
                : Settings.System.getInt(resolver, key, -1);
    }

    private boolean put(Namespace namespace, String key, int value) {
        boolean saved = namespace == Namespace.SECURE ? Settings.Secure.putInt(resolver, key, value)
                : Settings.System.putInt(resolver, key, value);
        return saved && read(namespace, key) == value;
    }

    private static boolean supportsLimit(int percent) {
        return percent >= 80 && percent <= 100 && percent % 5 == 0;
    }

    private void openBatterySettings() {
        if (open(new Intent("android.settings.BATTERY_HEALTH_SETTINGS").setPackage("com.android.settings"))) return;
        if (open(new Intent(Intent.ACTION_POWER_USAGE_SUMMARY).setPackage("com.oplus.battery"))) return;
        if (open(new Intent(Intent.ACTION_POWER_USAGE_SUMMARY).setPackage("com.android.settings"))) return;
        if (open(new Intent(Settings.ACTION_BATTERY_SAVER_SETTINGS))) return;
        open(new Intent(Settings.ACTION_SETTINGS));
    }

    private boolean open(Intent intent) {
        try {
            activity.startActivity(intent);
            return true;
        } catch (ActivityNotFoundException | SecurityException ignored) {
            return false;
        }
    }
}
