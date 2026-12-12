package app.dayrhythm.mobile;

import static app.dayrhythm.mobile.ReminderAlarmReceiver.CHANNEL_ID;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.ACTION_MARK_DONE;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.ACTION_SNOOZE;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.ACTION_DISMISS;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_ALARM_ID;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_NOTIF_ID;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_KIND;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_TITLE;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_BODY;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_MED_ID;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_DOSE_TIME;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_SNOOZE_MIN;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_FUSION;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.PREFS_ALARMS;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.KEY_CACHED_SCHEDULE;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.lastPrimaryAlertPostedMs;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationChannelGroup;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.app.NotificationCompat;

import org.json.JSONArray;
import org.json.JSONObject;

/** Alarm channel and the interactive alert notification (إيقاف / تم / تأجيل). */
final class AlarmNotifier {
    private AlarmNotifier() {
    }

    private static final String LEGACY_CHANNEL_ID = "dayrhythm_exact_alarms_v2";

    // The status bar shrinks setSmallIcon to a plain monochrome silhouette, so a full-color
    // launcher icon reads as the same indistinct blob for every category — prayer, water, task
    // and medication all looked identical at a glance. Each category now gets its own simple
    // shape (crescent, droplet, cross, calendar, check, bolt) so they're tellable apart by sight
    // the same way per-category tones already made them tellable apart by ear.
    private static int smallIconForKind(String kind) {
        if (kind == null) return R.drawable.ic_notif_default;
        switch (kind) {
            case "prayer":
                return R.drawable.ic_notif_prayer;
            case "water":
                return R.drawable.ic_notif_water;
            case "medication":
                return R.drawable.ic_notif_medication;
            case "event":
            case "calendar":
                return R.drawable.ic_notif_calendar;
            case "task":
            case "habit":
                return R.drawable.ic_notif_task;
            case "charge":
                return R.drawable.ic_notif_charge;
            default:
                return R.drawable.ic_notif_default;
        }
    }

    public static void ensureAlarmChannel(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        try {
            nm.deleteNotificationChannel(LEGACY_CHANNEL_ID);
            nm.deleteNotificationChannel("dayrhythm_keepalive_v2");
            nm.deleteNotificationChannel("dayrhythm_reminders_v3");
        } catch (Exception ignored) {
        }

        NotificationChannel existing = nm.getNotificationChannel(CHANNEL_ID);
        if (existing != null) return;

        NotificationChannel ch = new NotificationChannel(CHANNEL_ID, "تنبيهات إيقاع اليوم",
                NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("تنبيهات الصلاة وشرب الماء والعلاجات والمهام — بصوت التطبيق نفسه لكل نوع");
        ch.enableVibration(true);
        ch.setVibrationPattern(AlarmAudioEngine.VIBRATION_PATTERN);
        // No channel sound: the app plays its own sound for each category (playNativeAlarmSound).
        ch.setSound(null, null);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        ch.setBypassDnd(true);
        nm.createNotificationChannel(ch);
    }

    static boolean showInteractiveNotification(
            Context context,
            int notifId,
            String alarmId,
            String kind,
            String title,
            String body,
            String medId,
            String doseTime,
            int snoozeMin,
            boolean fullScreen,
            String fusionJson,
            boolean silent
    ) {
        final String fusion = fusionJson != null ? fusionJson : "";
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null || !nm.areNotificationsEnabled()) return false;

        ensureAlarmChannel(context);
        if (silent) PrayerSilence.ensureChannel(nm);
        NotificationChannel channel = nm.getNotificationChannel(silent ? PrayerSilence.CHANNEL_ID : CHANNEL_ID);
        if (channel == null || channel.getImportance() == NotificationManager.IMPORTANCE_NONE) return false;
        if (Build.VERSION.SDK_INT >= 28 && channel.getGroup() != null) {
            NotificationChannelGroup group = nm.getNotificationChannelGroup(channel.getGroup());
            if (group != null && group.isBlocked()) return false;
        }

        Intent openIntent = new Intent(context, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentPi = PendingIntent.getActivity(
                context,
                notifId,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent doneIntent = new Intent(context, ReminderAlarmReceiver.class);
        doneIntent.setAction(ACTION_MARK_DONE);
        doneIntent.putExtra(EXTRA_NOTIF_ID, notifId);
        doneIntent.putExtra(EXTRA_ALARM_ID, alarmId);
        doneIntent.putExtra(EXTRA_KIND, kind);
        doneIntent.putExtra(EXTRA_MED_ID, medId);
        doneIntent.putExtra(EXTRA_DOSE_TIME, doseTime);
        doneIntent.putExtra(EXTRA_FUSION, fusion);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        boolean mayNeedConfirmation = "medication".equals(kind)
                && MedicationDose.requiresConfirmation(System.currentTimeMillis(), MedicationDose.safeTime(fusion));
        PendingIntent donePi = mayNeedConfirmation
                ? PendingIntent.getActivity(context, notifId + 100_000,
                        doneIntent.setClass(context, MedicationTakenActivity.class), flags)
                : PendingIntent.getBroadcast(context, notifId + 100_000, doneIntent, flags);

        Intent snoozeIntent = new Intent(context, ReminderAlarmReceiver.class);
        snoozeIntent.setAction(ACTION_SNOOZE);
        snoozeIntent.putExtra(EXTRA_NOTIF_ID, notifId);
        snoozeIntent.putExtra(EXTRA_ALARM_ID, alarmId);
        snoozeIntent.putExtra(EXTRA_KIND, kind);
        snoozeIntent.putExtra(EXTRA_TITLE, title);
        snoozeIntent.putExtra(EXTRA_BODY, body);
        snoozeIntent.putExtra(EXTRA_MED_ID, medId);
        snoozeIntent.putExtra(EXTRA_DOSE_TIME, doseTime);
        snoozeIntent.putExtra(EXTRA_SNOOZE_MIN, snoozeMin);
        snoozeIntent.putExtra(EXTRA_FUSION, fusion);
        PendingIntent snoozePi = PendingIntent.getBroadcast(
                context,
                notifId + 200_000,
                snoozeIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        // Locked / screen off → full-screen alert (AlarmActivity). Phone in use → Android shows a
        // heads-up banner from the top instead, never a full-screen takeover.
        Intent fsIntent = new Intent(context, AlarmActivity.class);
        fsIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
        fsIntent.putExtra(EXTRA_NOTIF_ID, notifId);
        fsIntent.putExtra(EXTRA_ALARM_ID, alarmId);
        fsIntent.putExtra(EXTRA_KIND, kind);
        fsIntent.putExtra(EXTRA_TITLE, title);
        fsIntent.putExtra(EXTRA_BODY, body);
        fsIntent.putExtra(EXTRA_MED_ID, medId);
        fsIntent.putExtra(EXTRA_DOSE_TIME, doseTime);
        fsIntent.putExtra(EXTRA_SNOOZE_MIN, snoozeMin);
        fsIntent.putExtra(EXTRA_FUSION, fusion);
        PendingIntent fullScreenPi = PendingIntent.getActivity(
                context,
                notifId + 300_000,
                fsIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent dismissIntent = new Intent(context, ReminderAlarmReceiver.class);
        dismissIntent.setAction(ACTION_DISMISS);
        dismissIntent.putExtra(EXTRA_NOTIF_ID, notifId);
        dismissIntent.putExtra(EXTRA_ALARM_ID, alarmId);
        dismissIntent.putExtra(EXTRA_KIND, kind);
        dismissIntent.putExtra(EXTRA_MED_ID, medId);
        dismissIntent.putExtra(EXTRA_FUSION, fusion);
        PendingIntent dismissPi = PendingIntent.getBroadcast(
                context,
                notifId + 400_000,
                dismissIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String doneLabel = AlarmCardStyle.doneLabel(kind);
        String kindLabelAr = AlarmCardStyle.categoryLabel(kind, alarmId, fusion);

        String time12h = new java.text.SimpleDateFormat("hh:mm a", new java.util.Locale("ar")).format(new java.util.Date());
        String displayTitle = (title != null && !title.isEmpty()) ? title : "تنبيه إيقاع اليوم";
        String summary = displayTitle.contains(kindLabelAr) ? time12h : kindLabelAr + " · " + time12h;
        String baseDesc = (body != null && !body.trim().isEmpty()) ? body.trim() : summary;
        String occurrenceKey = QuickActionProcessor.fusionOccurrenceKey(fusion);
        String nextQueueHint = findNextScheduledSummary(context, alarmId, occurrenceKey);

        // Concise priority-ordered lines: 1) Core detail, 2) Next event
        StringBuilder richSb = new StringBuilder(baseDesc);
        if (doseTime != null && !doseTime.isEmpty() && "medication".equals(kind)) {
            richSb.append(" (").append(doseTime).append(")");
        }
        if (!nextQueueHint.isEmpty()) {
            richSb.append("\n⏭ ").append(nextQueueHint);
        }
        String shownBody = richSb.toString();

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, silent ? PrayerSilence.CHANNEL_ID : CHANNEL_ID)
                .setSmallIcon(smallIconForKind(kind))
                .setContentTitle(displayTitle)
                .setContentText(baseDesc)
                .setSubText(time12h)
                .setStyle(new NotificationCompat.BigTextStyle()
                        .setBigContentTitle(displayTitle)
                        .setSummaryText(summary)
                        .bigText(shownBody))
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setColor(0xFF7FFFD4)
                .setVibrate(AlarmAudioEngine.VIBRATION_PATTERN)
                // Tapping opens the app; the alert stays until an action, a swipe or the 1-minute timer.
                .setAutoCancel(false)
                .setContentIntent(contentPi)
                .setDeleteIntent(dismissPi)
                .addAction(0, "🔕 إيقاف", dismissPi)
                .addAction(0, doneLabel, donePi)
                .addAction(0, "⏰ تأجيل " + snoozeMin + " د", snoozePi);
        if (fullScreen) {
            builder.setFullScreenIntent(fullScreenPi, true);
        }
        if (silent) {
            // No timer: the user reads this after the prayer.
            builder.setSilent(true).setVibrate(null).setPriority(NotificationCompat.PRIORITY_LOW).setAutoCancel(true);
        }

        try {
            // Its own id, never the service's 1001: the service rewrites 1001 with the countdown
            // every few seconds, which wiped this alert (and its تم / تأجيل buttons) right away.
            nm.notify(notifId, builder.build());
            ActiveAlertStore.put(context, notifId, new AlertIdentity(occurrenceKey, alarmId, kind, medId));
            lastPrimaryAlertPostedMs = System.currentTimeMillis();
            return true;
        } catch (SecurityException ignored) {
            return false;
        }
    }

    public static String findNextScheduledSummary(Context context, String excludeAlarmId) {
        return findNextScheduledSummary(context, excludeAlarmId, "");
    }

    private static String findNextScheduledSummary(Context context, String excludeAlarmId, String excludeOccurrenceKey) {
        if (context == null) return "";
        try {
            SharedPreferences prefs = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE);
            String raw = prefs.getString(KEY_CACHED_SCHEDULE, "");
            if (raw == null || raw.isEmpty()) return "";
            JSONArray arr = new JSONArray(raw);
            long now = System.currentTimeMillis();
            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item == null || ScheduleAdvancer.matchesOccurrence(item, excludeOccurrenceKey, excludeAlarmId)) continue;
                long tMs = item.optLong("triggerAtMs", 0L);
                if (tMs > now + 20_000L) {
                    String nextTitle = item.optString("title", "").trim();
                    if (nextTitle.isEmpty()) continue;
                    String clock = new java.text.SimpleDateFormat("hh:mm a", new java.util.Locale("ar")).format(new java.util.Date(tMs));
                    return nextTitle + " (" + clock + ")";
                }
            }
        } catch (Exception ignored) {
        }
        return "";
    }
}
