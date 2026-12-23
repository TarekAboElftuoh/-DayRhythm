package app.dayrhythm.mobile;

import android.Manifest;
import android.app.Activity;
import android.app.AlarmManager;
import android.app.NotificationManager;
import android.content.Context;
import android.content.pm.PackageManager;
import android.os.Build;
import android.os.PowerManager;

import androidx.core.content.ContextCompat;

import org.json.JSONObject;

/** Snapshot of the system permissions the web settings screen shows. */
final class PermissionStatusJson {
    private PermissionStatusJson() {
    }

    static boolean headsUp(int importance) {
        return importance >= NotificationManager.IMPORTANCE_HIGH;
    }

    static String build(Activity activity) {
        try {
            JSONObject obj = new JSONObject();

            // 1. Notifications (Android 13+ / SDK 33)
            boolean notif = true;
            if (Build.VERSION.SDK_INT >= 33) {
                notif = ContextCompat.checkSelfPermission(
                        activity,
                        Manifest.permission.POST_NOTIFICATIONS
                ) == PackageManager.PERMISSION_GRANTED;
            }
            obj.put("notifications", notif && headsUp(AlarmNotifier.channelImportance(activity, false)));
            NotificationManager manager = activity.getSystemService(NotificationManager.class);
            android.app.NotificationChannel channel = manager == null ? null
                    : manager.getNotificationChannel(AlarmNotifier.channelId(manager));
            obj.put("canBypassDnd", channel != null && channel.canBypassDnd());

            // 2. Exact Alarm (Android 12+ / SDK 31)
            boolean exact = true;
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                try {
                    AlarmManager am = (AlarmManager) activity.getSystemService(Context.ALARM_SERVICE);
                    exact = (am != null && am.canScheduleExactAlarms());
                } catch (Exception ignored) {
                    exact = false;
                }
            }
            obj.put("exactAlarm", exact);

            // 3. Battery Optimizations (Unrestricted)
            boolean battery = false;
            try {
                PowerManager pm = (PowerManager) activity.getSystemService(Context.POWER_SERVICE);
                battery = (pm != null && pm.isIgnoringBatteryOptimizations(activity.getPackageName()));
            } catch (Exception ignored) {
                battery = true;
            }
            boolean restricted = Build.VERSION.SDK_INT >= 28
                    && activity.getSystemService(android.app.ActivityManager.class).isBackgroundRestricted();
            obj.put("backgroundRestricted", restricted);
            obj.put("batteryOptimization", battery && !restricted);

            // 4. Full Screen Intent (Android 14+ / SDK 34)
            boolean fsi = true;
            if (Build.VERSION.SDK_INT >= 34) {
                NotificationManager nm =
                        (NotificationManager) activity.getSystemService(Context.NOTIFICATION_SERVICE);
                fsi = (nm != null && nm.canUseFullScreenIntent());
            }
            obj.put("fullScreenIntent", fsi);

            // 5. DND / Notification Policy Access
            boolean dnd = false;
            try {
                NotificationManager nm =
                        (NotificationManager) activity.getSystemService(Context.NOTIFICATION_SERVICE);
                dnd = (nm != null && nm.isNotificationPolicyAccessGranted());
            } catch (Exception ignored) {
                dnd = false;
            }
            obj.put("dndPolicy", dnd);

            // 6. Location
            boolean loc = ContextCompat.checkSelfPermission(
                    activity,
                    Manifest.permission.ACCESS_FINE_LOCATION
            ) == PackageManager.PERMISSION_GRANTED;
            obj.put("location", loc);

            // 7. Live Alerts / Promoted Notifications (Android 16 / OxygenOS 16)
            boolean promotedAlerts = false;
            try {
                NotificationManager nm =
                        (NotificationManager) activity.getSystemService(Context.NOTIFICATION_SERVICE);
                if (notif && nm != null && nm.areNotificationsEnabled()) {
                    promotedAlerts = true;
                    if (Build.VERSION.SDK_INT >= 36) {
                        java.lang.reflect.Method canPromote =
                                NotificationManager.class.getMethod("canPostPromotedNotifications");
                        Object res = canPromote.invoke(nm);
                        if (res instanceof Boolean) {
                            promotedAlerts = (Boolean) res;
                        }
                    } else if (Build.VERSION.SDK_INT >= 26) {
                        android.app.NotificationChannel ch =
                                nm.getNotificationChannel(DayRhythmSyncService.CHANNEL_LIVE_ALERTS);
                        if (ch != null && ch.getImportance() == NotificationManager.IMPORTANCE_NONE) {
                            promotedAlerts = false;
                        }
                    }
                }
            } catch (Exception ignored) {
            }
            obj.put("promotedAlerts", promotedAlerts);
            obj.put("sdkInt", Build.VERSION.SDK_INT);

            return obj.toString();
        } catch (Exception e) {
            return "{}";
        }
    }
}
