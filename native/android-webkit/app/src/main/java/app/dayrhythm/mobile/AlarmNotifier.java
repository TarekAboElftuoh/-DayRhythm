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
/** Alarm channel and the unlocked-screen heads-up alert notification (تم / تأجيل / إيقاف). */
final class AlarmNotifier {
    private AlarmNotifier() {}
    private static final String LEGACY_CHANNEL_ID = "dayrhythm_exact_alarms_v2";
    private static final int PI_FLAGS = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
    private static int smallIconForKind(String kind) {
        if (kind == null) return R.drawable.ic_notif_default;
        switch (kind) {
            case "prayer": return R.drawable.ic_notif_prayer;
            case "water": return R.drawable.ic_notif_water;
            case "medication": return R.drawable.ic_notif_medication;
            case "event":
            case "calendar": return R.drawable.ic_notif_calendar;
            case "task":
            case "habit": return R.drawable.ic_notif_task;
            case "charge": return R.drawable.ic_notif_charge;
            default: return R.drawable.ic_notif_default;
        }
    }
    private static final String DND_ID = CHANNEL_ID + "_dnd";
    static String channelId(NotificationManager nm) {
        return nm.getNotificationChannel(DND_ID) == null ? CHANNEL_ID : DND_ID;
    }
    static boolean migrate(boolean access, boolean bypass, int importance) {
        return access && !bypass && importance >= NotificationManager.IMPORTANCE_HIGH;
    }
    public static void ensureAlarmChannel(Context context) {
        if (context == null || Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        if (nm.getNotificationChannel(DND_ID) != null) return;
        NotificationChannel old = nm.getNotificationChannel(CHANNEL_ID);
        boolean access = nm.isNotificationPolicyAccessGranted();
        if (old != null && !migrate(access, old.canBypassDnd(), old.getImportance())) return;
        try {
            nm.deleteNotificationChannel(LEGACY_CHANNEL_ID);
            nm.deleteNotificationChannel("dayrhythm_keepalive_v2");
            nm.deleteNotificationChannel("dayrhythm_reminders_v3");
        } catch (Exception ignored) {}
        NotificationChannel ch = new NotificationChannel(old == null ? CHANNEL_ID : DND_ID, "تنبيهات إيقاع اليوم", NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription("تنبيهات الصلاة وشرب الماء والعلاجات والمهام — بصوت التطبيق نفسه لكل نوع");
        ch.enableVibration(true);
        ch.setVibrationPattern(AlarmAudioEngine.VIBRATION_PATTERN);
        ch.setSound(null, null);
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        ch.setBypassDnd(access);
        nm.createNotificationChannel(ch);
    }
    static Intent baseActionIntent(Context context, String action, int notifId, String alarmId,
            String kind, String medId, String doseTime, String fusion) {
        return new Intent(context, ReminderAlarmReceiver.class)
                .setAction(action)
                .putExtra(EXTRA_NOTIF_ID, notifId)
                .putExtra(EXTRA_ALARM_ID, alarmId)
                .putExtra(EXTRA_KIND, kind)
                .putExtra(EXTRA_MED_ID, medId)
                .putExtra(EXTRA_DOSE_TIME, doseTime)
                .putExtra(EXTRA_FUSION, fusion);
    }
    // The engine supplies the sound. A null channel sound is normal, LOW/MIN are silent.
    static int channelImportance(Context context, boolean silent) {
        try {
            NotificationManager nm = context.getSystemService(NotificationManager.class);
            if (nm == null || !nm.areNotificationsEnabled()) return NotificationManager.IMPORTANCE_NONE;
            if (!silent) ensureAlarmChannel(context);
            String id = silent ? PrayerSilence.CHANNEL_ID : channelId(nm);
            NotificationChannel channel = nm.getNotificationChannel(id);
            if (channel == null) {
                if (silent) PrayerSilence.ensureChannel(nm);
                channel = nm.getNotificationChannel(id);
            }
            if (channel == null) return NotificationManager.IMPORTANCE_NONE;
            if (Build.VERSION.SDK_INT >= 28 && channel.getGroup() != null) {
                NotificationChannelGroup group = nm.getNotificationChannelGroup(channel.getGroup());
                if (group != null && group.isBlocked()) return NotificationManager.IMPORTANCE_NONE;
            }
            return channel.getImportance();
        } catch (RuntimeException unavailable) {
            return NotificationManager.IMPORTANCE_NONE;
        }
    }
    static void showInteractiveNotification(
            Context context, int notifId, String alarmId, String kind, String title, String body,
            String medId, String doseTime, int snoozeMin, boolean fullScreen, String fusionJson, boolean silent) {
        String fusion = fusionJson != null ? fusionJson : "";
        try {
            NotificationManager nm = context.getSystemService(NotificationManager.class);
            if (nm != null && channelImportance(context, silent) > NotificationManager.IMPORTANCE_NONE) {
                post(nm, context, notifId, alarmId, kind, title, body, medId, doseTime, snoozeMin, fullScreen, fusion, silent);
                lastPrimaryAlertPostedMs = System.currentTimeMillis();
            } else if (silent) return;
        } catch (RuntimeException ignored) {
            if (silent) return;
        }
        // Keep ringing alerts addressable even if Android suppressed the notification.
        String key = QuickActionProcessor.fusionOccurrenceKey(fusion);
        ActiveAlertStore.put(context, notifId, new AlertIdentity(key, alarmId, kind, medId));
    }

    private static void post(NotificationManager nm, Context context, int notifId, String alarmId, String kind,
            String title, String body, String medId, String doseTime, int snoozeMin, boolean fullScreen, String fusion, boolean silent) {
        Intent openIntent = new Intent(context, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent contentPi = PendingIntent.getActivity(context, notifId, openIntent, PI_FLAGS);

        Intent doneIntent = baseActionIntent(context, ACTION_MARK_DONE, notifId, alarmId, kind, medId, doseTime, fusion);
        boolean mayNeedConfirm = "medication".equals(kind)
                && MedicationDose.requiresConfirmation(System.currentTimeMillis(), MedicationDose.safeTime(fusion));
        PendingIntent donePi = mayNeedConfirm
                ? PendingIntent.getActivity(context, notifId + 100_000, doneIntent.setClass(context, MedicationTakenActivity.class), PI_FLAGS)
                : PendingIntent.getBroadcast(context, notifId + 100_000, doneIntent, PI_FLAGS);

        Intent snoozeIntent = baseActionIntent(context, ACTION_SNOOZE, notifId, alarmId, kind, medId, doseTime, fusion)
                .putExtra(EXTRA_TITLE, title).putExtra(EXTRA_BODY, body).putExtra(EXTRA_SNOOZE_MIN, snoozeMin);
        PendingIntent snoozePi = PendingIntent.getBroadcast(context, notifId + 200_000, snoozeIntent, PI_FLAGS);

        Intent fsIntent = new Intent(context, AlarmActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION)
                .putExtra(EXTRA_NOTIF_ID, notifId).putExtra(EXTRA_ALARM_ID, alarmId).putExtra(EXTRA_KIND, kind)
                .putExtra(EXTRA_TITLE, title).putExtra(EXTRA_BODY, body).putExtra(EXTRA_MED_ID, medId)
                .putExtra(EXTRA_DOSE_TIME, doseTime).putExtra(EXTRA_SNOOZE_MIN, snoozeMin).putExtra(EXTRA_FUSION, fusion);
        PendingIntent fullScreenPi = PendingIntent.getActivity(context, notifId + 300_000, fsIntent, PI_FLAGS, AlarmScreen.launchOptions());

        Intent dismissIntent = baseActionIntent(context, ACTION_DISMISS, notifId, alarmId, kind, medId, "", fusion);
        PendingIntent dismissPi = PendingIntent.getBroadcast(context, notifId + 400_000, dismissIntent, PI_FLAGS);

        String doneLabel = AlarmCardStyle.doneLabel(kind);
        String kindLabelAr = AlarmCardStyle.categoryLabel(kind, alarmId, fusion);
        String time12h = LiveStatusText.formatClock12hWestern(System.currentTimeMillis());
        String displayTitle = (title != null && !title.isEmpty()) ? title : "تنبيه إيقاع اليوم";
        String summary = displayTitle.contains(kindLabelAr) || AlertNames.within(kindLabelAr, displayTitle) ? time12h : kindLabelAr + " · " + time12h;
        String cleanBody = AlertNames.withoutEcho(body, displayTitle);
        String occurrenceKey = QuickActionProcessor.fusionOccurrenceKey(fusion);
        String nextQueueHint = findNextScheduledSummary(context, alarmId, occurrenceKey, displayTitle);

        String baseDesc = cleanBody.isEmpty() ? summary : cleanBody;
        StringBuilder richSb = new StringBuilder(baseDesc);
        if (doseTime != null && !doseTime.isEmpty() && "medication".equals(kind)) {
            richSb.append(" (").append(doseTime).append(")");
        }
        if (!nextQueueHint.isEmpty()) richSb.append("\nالتالي: ").append(nextQueueHint);

        NotificationCompat.Builder builder = new NotificationCompat.Builder(context, silent ? PrayerSilence.CHANNEL_ID : channelId(nm))
                .setSmallIcon(smallIconForKind(kind))
                .setContentTitle(displayTitle)
                .setContentText(baseDesc)
                .setSubText(time12h)
                .setStyle(new NotificationCompat.BigTextStyle()
                        .setBigContentTitle(displayTitle)
                        .setSummaryText(summary)
                        .bigText(richSb.toString()))
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setColor(0xFF0B6E58)
                .setVibrate(AlarmAudioEngine.VIBRATION_PATTERN)
                .setAutoCancel(false)
                .setContentIntent(contentPi)
                .setDeleteIntent(dismissPi);

        boolean isPrayer = "prayer".equals(kind);
        if (isPrayer) {
            builder.addAction(0, "إيقاف التنبيه", dismissPi);
        } else {
            builder.addAction(0, doneLabel, donePi)
                    .addAction(0, "تأجيل " + snoozeMin + " د", snoozePi)
                    .addAction(0, "إيقاف", dismissPi);
        }
        if (fullScreen) builder.setFullScreenIntent(fullScreenPi, true);
        if (silent) {
            builder.setSilent(true).setVibrate(null).setPriority(NotificationCompat.PRIORITY_LOW).setAutoCancel(true);
        }

        nm.notify(notifId, builder.build());
    }

    public static String findNextScheduledSummary(Context context, String excludeAlarmId) {
        return findNextScheduledSummary(context, excludeAlarmId, "", "");
    }

    public static String findNextScheduledSummary(Context context, String excludeAlarmId, String excludeTitle) {
        return findNextScheduledSummary(context, excludeAlarmId, "", excludeTitle);
    }

    private static String findNextScheduledSummary(Context context, String excludeAlarmId, String excludeOccurrenceKey, String excludeTitle) {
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
                    String name = LiveStatusText.itemName(excludeTitle);
                    if (!name.isEmpty() && name.equalsIgnoreCase(LiveStatusText.itemName(nextTitle))) continue;
                    return nextTitle + " (" + LiveStatusText.formatClock12hWestern(tMs) + ")";
                }
            }
        } catch (Exception ignored) {}
        return "";
    }
}
