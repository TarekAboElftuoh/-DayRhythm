package app.dayrhythm.mobile;

import android.Manifest;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;
import android.provider.Settings;

import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;

/** Runtime permission requests, one-time prompts and system settings openers. */
final class AndroidPermissionsHelper {
    private static final String KEY_BATTERY_PROMPTED = "battery_prompted_once";

    private final MainActivity activity;

    AndroidPermissionsHelper(MainActivity activity) {
        this.activity = activity;
    }

    void requestEssentialPermissions() {
        java.util.List<String> needed = new java.util.ArrayList<>();
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.ACCESS_FINE_LOCATION)
                != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.ACCESS_FINE_LOCATION);
        }
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.ACCESS_COARSE_LOCATION)
                != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.ACCESS_COARSE_LOCATION);
        }
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(activity, Manifest.permission.POST_NOTIFICATIONS)
                != PackageManager.PERMISSION_GRANTED) {
            needed.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!needed.isEmpty()) {
            ActivityCompat.requestPermissions(
                    activity,
                    needed.toArray(new String[0]),
                    201
            );
        }
    }

    /** WebView geolocation prompt: ask for the OS location permission if still missing. */
    void requestLocationIfMissing() {
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.ACCESS_FINE_LOCATION)
                != PackageManager.PERMISSION_GRANTED) {
            ActivityCompat.requestPermissions(
                    activity,
                    new String[]{
                            Manifest.permission.ACCESS_FINE_LOCATION,
                            Manifest.permission.ACCESS_COARSE_LOCATION
                    },
                    202
            );
        }
    }

    /**
     * Android 14+: full-screen alerts need "Full screen notifications" access; without it the alarm is
     * downgraded to a banner even on the lock screen. Ask once.
     */
    void promptFullScreenAlertsOnce() {
        if (Build.VERSION.SDK_INT < 34) return;
        SharedPreferences prefs = activity.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE);
        if (prefs.getBoolean("full_screen_alerts_prompted", false)) return;
        try {
            android.app.NotificationManager nm =
                    (android.app.NotificationManager) activity.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null && !nm.canUseFullScreenIntent()) {
                prefs.edit().putBoolean("full_screen_alerts_prompted", true).apply();
                Intent i = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT);
                i.setData(Uri.parse("package:" + activity.getPackageName()));
                activity.startActivity(i);
            }
        } catch (Exception ignored) {
        }
    }

    void promptBatteryWhitelistOnce() {
        SharedPreferences prefs = activity.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE);
        if (prefs.getBoolean(KEY_BATTERY_PROMPTED, false)) return;
        prefs.edit().putBoolean(KEY_BATTERY_PROMPTED, true).apply();

        try {
            PowerManager pm = (PowerManager) activity.getSystemService(Context.POWER_SERVICE);
            if (pm != null && !pm.isIgnoringBatteryOptimizations(activity.getPackageName())) {
                Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + activity.getPackageName()));
                activity.startActivity(intent);
            }
        } catch (Exception ignored) {
            // Optional on devices without battery optimization dialog
        }
    }

    void openExactAlarmSettings() {
        activity.runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT >= 31) {
                try {
                    Intent intent = new Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM);
                    intent.setData(Uri.parse("package:" + activity.getPackageName()));
                    activity.startActivity(intent);
                } catch (Exception e) {
                    openAppSystemSettings();
                }
            } else {
                openAppSystemSettings();
            }
        });
    }

    void openBatteryOptimizationSettings() {
        activity.runOnUiThread(() -> {
            try {
                Intent intent = new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS);
                intent.setData(Uri.parse("package:" + activity.getPackageName()));
                activity.startActivity(intent);
            } catch (Exception e) {
                openAppSystemSettings();
            }
        });
    }

    void openFullScreenIntentSettings() {
        activity.runOnUiThread(() -> {
            if (Build.VERSION.SDK_INT >= 34) {
                try {
                    Intent intent = new Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT);
                    intent.setData(Uri.parse("package:" + activity.getPackageName()));
                    activity.startActivity(intent);
                } catch (Exception e) {
                    openAppSystemSettings();
                }
            } else {
                openAppSystemSettings();
            }
        });
    }

    void openDndSettings() {
        activity.runOnUiThread(() -> {
            try {
                Intent intent = new Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS);
                activity.startActivity(intent);
            } catch (Exception e) {
                openAppSystemSettings();
            }
        });
    }

    void openLiveAlertSettings() {
        activity.runOnUiThread(() -> {
            try {
                Intent promo = new Intent("android.settings.APP_NOTIFICATION_PROMOTION_SETTINGS");
                promo.putExtra(Settings.EXTRA_APP_PACKAGE, activity.getPackageName());
                if (promo.resolveActivity(activity.getPackageManager()) != null) {
                    activity.startActivity(promo);
                    return;
                }
            } catch (Exception ignored) {
            }
            try {
                if (Build.VERSION.SDK_INT >= 26) {
                    Intent channelIntent = new Intent(Settings.ACTION_CHANNEL_NOTIFICATION_SETTINGS);
                    channelIntent.putExtra(Settings.EXTRA_APP_PACKAGE, activity.getPackageName());
                    channelIntent.putExtra(Settings.EXTRA_CHANNEL_ID, DayRhythmSyncService.CHANNEL_LIVE_ALERTS);
                    if (channelIntent.resolveActivity(activity.getPackageManager()) != null) {
                        activity.startActivity(channelIntent);
                        return;
                    }
                }
            } catch (Exception ignored) {
            }
            try {
                Intent intent = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                intent.putExtra(Settings.EXTRA_APP_PACKAGE, activity.getPackageName());
                activity.startActivity(intent);
            } catch (Exception e) {
                openAppSystemSettings();
            }
        });
    }

    void openWriteSettings() {
        openSpecialAccess(Settings.ACTION_MANAGE_WRITE_SETTINGS);
    }

    void openOverlaySettings() {
        openSpecialAccess(Settings.ACTION_MANAGE_OVERLAY_PERMISSION);
    }

    private void openSpecialAccess(String action) {
        activity.runOnUiThread(() -> {
            try {
                activity.startActivity(new Intent(action, Uri.fromParts("package", activity.getPackageName(), null)));
            } catch (RuntimeException unavailable) {
                openAppSystemSettings();
            }
        });
    }

    void openAppSystemSettings() {
        activity.runOnUiThread(() -> {
            try {
                Intent intent = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                intent.setData(Uri.parse("package:" + activity.getPackageName()));
                activity.startActivity(intent);
            } catch (Exception ignored) {
            }
        });
    }
}
