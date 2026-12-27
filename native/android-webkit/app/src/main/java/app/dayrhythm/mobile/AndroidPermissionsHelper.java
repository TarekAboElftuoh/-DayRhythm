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
    private static final String KEY_BATTERY_PROMPTED = "battery_settings_visited";

    private final MainActivity activity;

    AndroidPermissionsHelper(MainActivity activity) {
        this.activity = activity;
    }

    void requestEssentialPermissions() {
        if (waiting != 0) return;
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
            waiting = 201;
            ActivityCompat.requestPermissions(
                    activity,
                    needed.toArray(new String[0]),
                    201
            );
        }
    }

    /** WebView geolocation prompt: ask for the OS location permission if still missing. */
    void requestLocationIfMissing() {
        if (waiting != 0) return;
        if (ContextCompat.checkSelfPermission(activity, Manifest.permission.ACCESS_FINE_LOCATION)
                != PackageManager.PERMISSION_GRANTED) {
            waiting = 202;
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

    private int waiting;
    private boolean started;
    private int step;
    static String visitedKey(int request) {
        return request == 203 ? KEY_BATTERY_PROMPTED : request == 204 ? "full_screen_alerts_visited" : null;
    }

    void returned(int request) {
        if (waiting != request || request == 0) return;
        waiting = 0;
        String key = visitedKey(request);
        if (key != null) activity.getSharedPreferences(MainActivity.PREFS_NAME, 0).edit().putBoolean(key, true).apply();
        if (MainActivity.isInForeground) activity.getWindow().getDecorView().post(this::advance);
    }

    void advance() {
        if (!MainActivity.isInForeground || waiting != 0 || activity.isFinishing()) return;
        if (!started) {
            started = true;
            requestEssentialPermissions();
            if (waiting != 0) return;
        }
        SharedPreferences prefs = activity.getSharedPreferences(MainActivity.PREFS_NAME, 0);
        while (step < 2) {
            int request = 203 + step++;
            if (prefs.getBoolean(visitedKey(request), false)) continue;
            try {
                String action;
                if (request == 203) {
                    if (activity.getSystemService(PowerManager.class)
                            .isIgnoringBatteryOptimizations(activity.getPackageName())) continue;
                    action = Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS;
                } else {
                    if (Build.VERSION.SDK_INT < 34 || activity.getSystemService(android.app.NotificationManager.class)
                            .canUseFullScreenIntent()) continue;
                    action = Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT;
                }
                waiting = request;
                activity.startActivityForResult(new Intent(action, Uri.parse("package:" + activity.getPackageName())), request);
                return;
            } catch (RuntimeException unavailable) { waiting = 0; }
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
