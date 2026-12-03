package app.dayrhythm.mobile;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.SharedPreferences;
import android.service.notification.StatusBarNotification;

import org.json.JSONArray;
import org.json.JSONObject;

/** Today's after-Adhan silence windows (written by the page) and the silent channel used inside them. */
final class PrayerSilence {
    static final String CHANNEL_ID = "dayrhythm_prayer_silent";
    private static final String KEY_WINDOWS = "prayer_silence_windows_json";

    private PrayerSilence() {
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE);
    }

    /** A batch without the field (boot reschedule, PC cloud sync) keeps the stored windows. */
    static void save(Context context, JSONObject batch) {
        JSONArray windows = batch.optJSONArray("prayerSilence");
        if (windows != null) prefs(context).edit().putString(KEY_WINDOWS, windows.toString()).apply();
    }

    private static boolean isActive(Context context, long nowMs) {
        try {
            JSONArray windows = new JSONArray(prefs(context).getString(KEY_WINDOWS, "[]"));
            for (int i = 0; i < windows.length(); i++) {
                JSONObject w = windows.optJSONObject(i);
                if (w != null && nowMs >= w.optLong("startMs") && nowMs < w.optLong("endMs")) return true;
            }
        } catch (Exception ignored) {
        }
        return false;
    }

    /** Prayer, focus completion and wake / suhoor / nap alarms still ring, same as the web rules. */
    static boolean silences(Context context, String kind, String alarmId) {
        if ("prayer".equals(kind) || "pomodoro".equals(kind)) return false;
        if (alarmId != null && (alarmId.startsWith("wake_") || alarmId.startsWith("suhoor_")
                || alarmId.startsWith("sleep_nap_wake_"))) return false;
        return isActive(context, System.currentTimeMillis());
    }

    /** Channel sound and vibration are fixed by Android at creation, so silence needs its own channel. */
    static void ensureChannel(NotificationManager nm) {
        NotificationChannel channel = new NotificationChannel(
                CHANNEL_ID, "تنبيهات صامتة وقت الصلاة", NotificationManager.IMPORTANCE_LOW);
        channel.setSound(null, null);
        channel.enableVibration(false);
        nm.createNotificationChannel(channel);
    }

    /** True for a posted silent notification, which "silence everything" must leave in the shade. */
    static boolean isSilentNotification(Context context, int notifId) {
        try {
            NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            for (StatusBarNotification n : nm.getActiveNotifications()) {
                if (n.getId() == notifId) return CHANNEL_ID.equals(n.getNotification().getChannelId());
            }
        } catch (Exception ignored) {
        }
        return false;
    }
}
