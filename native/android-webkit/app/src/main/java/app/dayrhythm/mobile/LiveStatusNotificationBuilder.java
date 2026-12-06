package app.dayrhythm.mobile;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.util.Log;
import android.view.View;
import android.widget.RemoteViews;

import androidx.core.app.NotificationCompat;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

import static app.dayrhythm.mobile.LiveStatusText.*;

/** Notification channels and the persistent countdown / charging notification (ID 1001). */
final class LiveStatusNotificationBuilder {
    private static final String TAG = DayRhythmSyncService.TAG;

    private final DayRhythmSyncService service;
    private String lastNotifStateKey = "";
    private long lastNotifPostMs = 0L;

    LiveStatusNotificationBuilder(DayRhythmSyncService service) {
        this.service = service;
    }

    void createNotificationChannels() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationManager nm = (NotificationManager) service.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;

            try {
                nm.deleteNotificationChannel("dayrhythm_live_alerts_v1");
                nm.deleteNotificationChannel("dayrhythm_live_alerts_v2");
                nm.deleteNotificationChannel(DayRhythmSyncService.CHANNEL_KEEPALIVE);
            } catch (Exception e) {
                Log.w(TAG, "delete legacy channels failed", e);
            }

            NotificationChannel liveAlerts = new NotificationChannel(
                    DayRhythmSyncService.CHANNEL_LIVE_ALERTS,
                    "العد التنازلي للمهمة القادمة (Live Alert)",
                    NotificationManager.IMPORTANCE_DEFAULT
            );
            liveAlerts.setDescription("يعرض اسم المهمة القادمة والعد التنازلي التفاعلي بجوار ثقب الكاميرا (OnePlus 12R)");
            liveAlerts.setShowBadge(false);
            liveAlerts.setSound(null, null);
            liveAlerts.enableVibration(false);
            liveAlerts.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            nm.createNotificationChannel(liveAlerts);

            // Ensure high-priority audio alarm channel is initialized up-front
            ReminderAlarmReceiver.ensureAlarmChannel(service);
        }
    }

    private String computeNotifStateKey() {
        LiveState s = service.state;
        BatteryChargeMonitor b = service.battery;
        long nowMs = System.currentTimeMillis();
        long remainingMs = s.liveTargetEpochMs - nowMs;
        boolean hasUpcoming = s.liveTargetEpochMs > nowMs + 1000L;
        long bucketSec = 0L;
        if (hasUpcoming) {
            bucketSec = (remainingMs <= 60_000L)
                    ? ((remainingMs + 999L) / 1000L)
                    : (1000L + ((remainingMs + 59_999L) / 60_000L));
        }
        long schedRemainingMs = s.schedTargetEpochMs - nowMs;
        long schedBucketSec = (s.schedTargetEpochMs > nowMs + 1000L)
                ? ((schedRemainingMs <= 60_000L)
                ? ((schedRemainingMs + 999L) / 1000L)
                : (1000L + ((schedRemainingMs + 59_999L) / 60_000L)))
                : 0L;
        return bucketSec + "|" + schedBucketSec + "|" + s.liveEmoji + "|" + s.liveTitle + "|" + s.liveStatusLabel + "|" + s.liveKind
                + "|" + s.liveTargetEpochMs + "|" + s.liveAlertsEnabled + "|" + s.liveAlertsLeadMinutes
                + "|" + s.liveAlertsAlwaysOn + "|" + s.liveAlertsShowCharging + "|" + s.liveDescription
                + "|" + s.liveClockLabel + "|" + s.liveNextUpSummary
                + "|" + s.schedEmoji + "|" + s.schedTitle + "|" + s.schedStatusLabel + "|" + s.schedDescription
                + "|" + s.schedClockLabel + "|" + s.schedTargetEpochMs + "|" + s.schedNextUpSummary
                + "|" + s.persistentCountdownEnabled + "|" + b.lastBroadcastCharging + "|" + b.lastBroadcastBatteryLevel
                + "|" + b.lastBroadcastLimit + "|" + b.lastBroadcastEtaMinutes + "|" + s.syncSubtitle;
    }

    /** Records the state being posted through startForeground, so refresh() can skip repeats. */
    void markPosted() {
        lastNotifStateKey = computeNotifStateKey();
        lastNotifPostMs = System.currentTimeMillis();
    }

    void refresh() {
        NotificationManager nm = (NotificationManager) service.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        long nowMs = System.currentTimeMillis();
        String nextKey = computeNotifStateKey();
        if (nextKey.equals(lastNotifStateKey) && nowMs - lastNotifPostMs < 55_000L) {
            return;
        }
        try {
            Notification notif = build();
            lastNotifStateKey = nextKey;
            lastNotifPostMs = nowMs;
            nm.notify(DayRhythmSyncService.NOTIF_KEEPALIVE_ID, notif);
        } catch (SecurityException e) {
            Log.w(TAG, "persistent notification blocked", e);
        }
    }

    Notification build() {
        LiveState s = service.state;
        BatteryChargeMonitor b = service.battery;
        Intent openIntent = new Intent(service, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(
                service,
                0,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        long nowMs = System.currentTimeMillis();
        boolean isChargingNow = b.lastBroadcastCharging && b.lastBroadcastBatteryLevel >= 0;
        boolean chargePromote = s.liveAlertsEnabled && s.liveAlertsShowCharging && isChargingNow;

        String capsuleEmoji = sanitizeEmojis(s.liveEmoji, 1);
        if (capsuleEmoji.isEmpty()) capsuleEmoji = "📅";
        int accentColor = resolveEmojiAccentColor(capsuleEmoji);

        int smallIcon = getSmallIconForKind(
                chargePromote && s.schedTargetEpochMs <= nowMs + 1000L ? "charge" : s.liveKind
        );

        NotificationCompat.Builder builder = new NotificationCompat.Builder(service, DayRhythmSyncService.CHANNEL_LIVE_ALERTS)
                .setSmallIcon(smallIcon)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setGroup("dayrhythm_schedule_group")
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setContentIntent(pi);

        String chargeTag = "";
        if (isChargingNow) {
            String etaStr = b.lastBroadcastEtaMinutes > 0
                    ? (b.lastBroadcastEtaMinutes + "د")
                    : (b.lastBroadcastBatteryLevel >= b.lastBroadcastLimit ? "افصل الشاحن" : "يشحن");
            chargeTag = sanitizeEmojis("⚡ " + b.lastBroadcastBatteryLevel + "% · " + etaStr, 1);
        }

        // Fixed Schedule Notification (ID 1001) — never carries Live Alert / Promoted Ongoing flags
        boolean hasUpcomingSchedule = s.schedTargetEpochMs > nowMs + 1000L;
        if (hasUpcomingSchedule && s.persistentCountdownEnabled) {
            long schedRemMs = s.schedTargetEpochMs - nowMs;
            String cleanSched = cleanDisplayTitle(s.schedTitle.isEmpty() ? s.schedStatusLabel : s.schedTitle);
            if (cleanSched.isEmpty()) cleanSched = s.schedTitle.isEmpty() ? s.schedStatusLabel : s.schedTitle;
            String safeSchedEmoji = sanitizeEmojis(resolveScheduleEmojiPair(s.schedEmoji, cleanSched), 1);
            accentColor = resolveEmojiAccentColor(safeSchedEmoji);
            String titleLine = sanitizeEmojis((safeSchedEmoji.isEmpty() ? "" : safeSchedEmoji + " ") + cleanSched, 1);
            String targetClock = !s.schedClockLabel.isEmpty()
                    ? s.schedClockLabel
                    : new SimpleDateFormat("hh:mm a", new Locale("ar")).format(new Date(s.schedTargetEpochMs));
            String countdownText = formatArabicCountdown(schedRemMs);
            String contentLine = sanitizeEmojis(
                    targetClock.isEmpty() ? countdownText : (targetClock + " · " + countdownText),
                    1
            );

            long progressWindowMs = Math.max(60 * 60_000L, s.getEffectiveLeadWindowMs());
            long clampedRemMs = Math.max(0L, Math.min(progressWindowMs, schedRemMs));
            int progressPct = (int) Math.round(((progressWindowMs - clampedRemMs) * 100.0) / progressWindowMs);
            progressPct = Math.max(0, Math.min(100, progressPct));

            String cleanNote = sanitizeEmojis(extractCleanNote(s.schedDescription, cleanSched, targetClock), 1);
            String nextUp = buildNextUpLine(s.schedNextUpSummary, cleanSched, titleLine);

            RemoteViews collapsed = new RemoteViews(service.getPackageName(), R.layout.notif_countdown);
            bindHeroRow(collapsed, titleLine, countdownText, progressPct);

            RemoteViews expanded = new RemoteViews(service.getPackageName(), R.layout.notif_schedule_expanded);
            bindHeroRow(expanded, titleLine, countdownText, progressPct);

            boolean hasNote = !cleanNote.isEmpty();
            expanded.setViewVisibility(R.id.notifNoteText, hasNote ? View.VISIBLE : View.GONE);
            if (hasNote) expanded.setTextViewText(R.id.notifNoteText, cleanNote);

            boolean hasNextUp = !nextUp.isEmpty();
            boolean hasCharge = !chargeTag.isEmpty();
            boolean hasFooter = hasNextUp || hasCharge;
            expanded.setViewVisibility(R.id.notifFooterRow, hasFooter ? View.VISIBLE : View.GONE);
            expanded.setViewVisibility(R.id.notifNextUpText, hasNextUp ? View.VISIBLE : View.GONE);
            if (hasNextUp) expanded.setTextViewText(R.id.notifNextUpText, nextUp);
            expanded.setViewVisibility(R.id.notifChargeTag, hasCharge ? View.VISIBLE : View.GONE);
            if (hasCharge) expanded.setTextViewText(R.id.notifChargeTag, chargeTag);

            expanded.setViewVisibility(R.id.notifDivider, (hasNote || hasFooter) ? View.VISIBLE : View.GONE);

            builder.setContentTitle(titleLine)
                    .setContentText(contentLine)
                    .setSubText(targetClock)
                    .setShowWhen(false)
                    .setStyle(new NotificationCompat.DecoratedCustomViewStyle())
                    .setCustomContentView(collapsed)
                    .setCustomBigContentView(expanded)
                    .setColor(accentColor)
                    .setCategory(NotificationCompat.CATEGORY_EVENT);
        } else if (chargePromote) {
            int chargeColor = b.lastBroadcastBatteryLevel >= b.lastBroadcastLimit ? 0xFF4ADE80 : accentColor;
            StringBuilder bigSb = new StringBuilder();
            if (b.lastBroadcastBatteryLevel >= b.lastBroadcastLimit) {
                bigSb.append("🔋 وصل للحد (").append(b.lastBroadcastLimit).append("%) — افصل الشاحن");
            } else if (b.lastBroadcastEtaMinutes > 0) {
                bigSb.append("⚡ ").append(b.lastBroadcastBatteryLevel).append("% من ").append(b.lastBroadcastLimit).append("% · متبقي ~").append(b.lastBroadcastEtaMinutes).append(" د");
            } else {
                bigSb.append("⚡ الشحن ").append(b.lastBroadcastBatteryLevel).append("% / ").append(b.lastBroadcastLimit).append("%");
            }
            String safeChargeTitle = sanitizeEmojis(chargeTag, 1);
            String shortSub = "حد الشحن " + b.lastBroadcastLimit + "%";

            builder.setContentTitle(safeChargeTitle)
                    .setContentText(shortSub)
                    .setSubText(b.lastBroadcastBatteryLevel + "%")
                    .setShowWhen(false)
                    .setUsesChronometer(false)
                    .setColor(chargeColor)
                    .setCategory(NotificationCompat.CATEGORY_PROGRESS)
                    .setStyle(new NotificationCompat.BigTextStyle()
                            .setBigContentTitle(safeChargeTitle)
                            .bigText(sanitizeEmojis(bigSb.toString(), 1)));

            if (b.lastBroadcastBatteryLevel >= b.lastBroadcastLimit) {
                Intent dismissChargeIntent = new Intent(service, ReminderAlarmReceiver.class);
                dismissChargeIntent.setAction(ReminderAlarmReceiver.ACTION_DISMISS);
                dismissChargeIntent.putExtra(ReminderAlarmReceiver.EXTRA_NOTIF_ID, DayRhythmSyncService.NOTIF_KEEPALIVE_ID);
                dismissChargeIntent.putExtra(ReminderAlarmReceiver.EXTRA_KIND, "charge");
                PendingIntent dismissPi = PendingIntent.getBroadcast(
                        service,
                        9105,
                        dismissChargeIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                builder.addAction(new NotificationCompat.Action.Builder(
                        R.drawable.ic_notif_charge,
                        "✓ فصلت الشاحن",
                        dismissPi
                ).build());
            }
        } else {
            String idleTitle = sanitizeEmojis("📅 جدول اليوم", 1);
            String idleBody = "لا مواعيد مجدولة متبقية";

            builder.setContentTitle(idleTitle)
                    .setContentText(idleBody)
                    .setShowWhen(false)
                    .setUsesChronometer(false)
                    .setColor(accentColor)
                    .setCategory(NotificationCompat.CATEGORY_STATUS);
        }

        return builder.build();
    }

    private static void bindHeroRow(RemoteViews rv, String title, String countdown, int progressPct) {
        rv.setTextViewText(R.id.notifNextTitle, title);
        rv.setTextViewText(R.id.notifCountdownText, countdown);
        rv.setProgressBar(R.id.notifProgress, 100, progressPct, false);
    }

    private static String buildNextUpLine(String rawNextUp, String cleanSched, String titleLine) {
        if (rawNextUp == null) return "";
        String nextUp = sanitizeEmojis(rawNextUp.trim(), 1);
        if (nextUp.isEmpty()) return "";
        String cleanNext = cleanDisplayTitle(nextUp).replaceFirst("^التالي:\\s*", "").trim();
        if (cleanNext.isEmpty()
                || cleanNext.equalsIgnoreCase(cleanSched)
                || nextUp.equalsIgnoreCase(titleLine)
                || (!cleanSched.isEmpty() && cleanNext.startsWith(cleanSched + " "))) {
            return "";
        }
        return nextUp.startsWith("التالي:") ? nextUp : ("التالي: " + nextUp);
    }
}
