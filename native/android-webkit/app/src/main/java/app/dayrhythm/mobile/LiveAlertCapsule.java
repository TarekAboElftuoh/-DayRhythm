package app.dayrhythm.mobile;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.os.Build;
import android.os.Bundle;
import android.util.Log;

import static app.dayrhythm.mobile.LiveStatusText.*;

/** OxygenOS Live Alerts capsule (promoted ongoing notification, ID 1002). */
final class LiveAlertCapsule {
    private static final String TAG = DayRhythmSyncService.TAG;
    private static final int NOTIF_LIVE_ALERT_ID = 1002;

    private final DayRhythmSyncService service;
    private final Runnable retryAfterAlarm = this::refresh;
    private boolean liveIslandCurrentlyShown = false;
    private String lastLiveAlertStateKey = "";

    LiveAlertCapsule(DayRhythmSyncService service) {
        this.service = service;
    }

    private static void applyPlatformLiveAlertFlags(
            Notification.Builder nb,
            Bundle extras,
            boolean shouldPromote,
            String shortPillText
    ) {
        if (shouldPromote) {
            String safeChip = shortPillText != null ? shortPillText.trim() : "";
            extras.putBoolean("android.requestPromotedOngoing", true);
            if (!safeChip.isEmpty()) {
                extras.putString("android.shortCriticalText", safeChip);
                if (Build.VERSION.SDK_INT >= 36) {
                    nb.setShortCriticalText(safeChip);
                }
            }
        } else {
            extras.putBoolean("android.requestPromotedOngoing", false);
        }
    }

    void refresh() {
        NotificationManager nm = (NotificationManager) service.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        service.handler.removeCallbacks(retryAfterAlarm);
        LiveState s = service.state;
        BatteryChargeMonitor b = service.battery;
        long nowMs = System.currentTimeMillis();
        long remainingMs = s.liveTargetEpochMs - nowMs;
        FocusSession focus = s.liveAlertsEnabled ? FocusAlarm.active(service, nowMs) : null;
        boolean inLeadWindow = focus == null && s.liveAlertsEnabled && remainingMs > 0L
                && (s.liveAlertsAlwaysOn || remainingMs <= s.getEffectiveLeadWindowMs());
        boolean isChargingNow = b.lastBroadcastCharging && b.lastBroadcastBatteryLevel >= 0;
        boolean chargePromote = focus == null && s.liveAlertsEnabled && s.liveAlertsShowCharging && isChargingNow;

        // A promoted Live Alert posted while the primary alarm notification is up steals its
        // heads-up slot on OxygenOS — stand down for that alert's 60s active window.
        boolean primaryAlertActive = nowMs - ReminderAlarmReceiver.lastPrimaryAlertPostedMs < 60_000L;
        if ((focus == null && !inLeadWindow && !chargePromote) || primaryAlertActive) {
            if (liveIslandCurrentlyShown || !lastLiveAlertStateKey.isEmpty()) {
                cancel();
            }
            if (primaryAlertActive && (focus != null || chargePromote || inLeadWindow)) {
                service.handler.postDelayed(retryAfterAlarm, ReminderAlarmReceiver.lastPrimaryAlertPostedMs + 60_000L - nowMs);
            }
            return;
        }

        String capsuleEmoji;
        String compactPill;
        String expandedTitle;
        String expandedText;
        int accentColor;
        String iconKind;
        long countdownTargetMs = 0L;

        if (focus != null) {
            capsuleEmoji = "";
            long focusRemMs = Math.max(0L, focus.end - nowMs);
            compactPill = focus.paused() ? "متوقف" : formatLivePillCountdown(focusRemMs);
            expandedTitle = focus.title;
            expandedText = focus.summary(nowMs);
            accentColor = 0xFF7FFFD4;
            iconKind = "task";
            countdownTargetMs = focus.end;
        } else if (inLeadWindow) {
            capsuleEmoji = sanitizeEmojis(s.liveEmoji, 1);
            if (capsuleEmoji.isEmpty()) capsuleEmoji = "📅";
            // OxygenOS 16 falls back to contentTitle (event name) in the pill if shortCriticalText is empty.
            compactPill = formatLivePillCountdown(remainingMs);
            String cleanTitle = cleanDisplayTitle(s.liveTitle);
            if (cleanTitle.isEmpty()) cleanTitle = cleanDisplayTitle(s.liveStatusLabel);
            if (cleanTitle.isEmpty()) cleanTitle = "المهمة القادمة";
            expandedTitle = sanitizeEmojis(cleanTitle, 1);
            if (expandedTitle.isEmpty()) expandedTitle = "المهمة القادمة";
            expandedText = "متبقي " + compactPill;
            accentColor = LiveAlertStyleHelper.resolveEmojiAccentColor(capsuleEmoji);
            iconKind = s.liveKind;
            countdownTargetMs = s.liveTargetEpochMs;
        } else {
            capsuleEmoji = b.lastBroadcastBatteryLevel >= b.lastBroadcastLimit ? "🔋" : "⚡";
            compactPill = formatRtlChip(capsuleEmoji, b.lastBroadcastBatteryLevel + "%");
            expandedTitle = b.lastBroadcastBatteryLevel >= b.lastBroadcastLimit
                    ? sanitizeEmojis("🔋 وصل للحد (" + b.lastBroadcastLimit + "%) — افصل الشاحن", 1)
                    : sanitizeEmojis("⚡ الشحن " + b.lastBroadcastBatteryLevel + "% / " + b.lastBroadcastLimit + "%", 1);
            expandedText = b.lastBroadcastEtaMinutes > 0
                    ? ("متبقي ~" + b.lastBroadcastEtaMinutes + " د")
                    : null;
            accentColor = LiveAlertStyleHelper.resolveEmojiAccentColor(capsuleEmoji);
            iconKind = "charge";
        }

        String nextKey = inLeadWindow + "|" + countdownTargetMs + "|" + chargePromote
                + "|" + capsuleEmoji + "|" + (compactPill != null ? compactPill : "")
                + "|" + expandedTitle + "|" + (expandedText != null ? expandedText : "")
                + "|" + accentColor + "|" + iconKind + "|" + (focus == null ? "" : focus.revision());
        if (nextKey.equals(lastLiveAlertStateKey) && liveIslandCurrentlyShown) {
            return;
        }

        Intent openIntent = new Intent(service, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent pi = PendingIntent.getActivity(
                service,
                1,
                openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Icon smallIcon = inLeadWindow
                ? LiveAlertStyleHelper.createEmojiSmallIcon(service, capsuleEmoji)
                : Icon.createWithResource(service, LiveAlertStyleHelper.getSmallIconForKind(iconKind));

        Bundle liveExtras = new Bundle();
        Notification.Builder builder = new Notification.Builder(service, DayRhythmSyncService.CHANNEL_LIVE_ALERTS)
                .setSmallIcon(smallIcon)
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(pi)
                .setContentTitle(expandedTitle)
                .setContentText(expandedText)
                .setSubText(null)
                .setColor(accentColor)
                .setShowWhen(false)
                .setUsesChronometer(false)
                .setCategory(Notification.CATEGORY_PROGRESS);

        if (countdownTargetMs > 0L) builder.setWhen(countdownTargetMs);
        if (focus != null) new FocusNotification(service, focus, nowMs).addActions(builder);

        applyPlatformLiveAlertFlags(builder, liveExtras, true, compactPill);
        builder.addExtras(liveExtras);

        try {
            nm.notify(NOTIF_LIVE_ALERT_ID, builder.build());
            liveIslandCurrentlyShown = true;
            lastLiveAlertStateKey = nextKey;
        } catch (SecurityException e) {
            Log.w(TAG, "live alert notification blocked", e);
        }
    }

    void cancel() {
        service.handler.removeCallbacks(retryAfterAlarm);
        NotificationManager nm = (NotificationManager) service.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(NOTIF_LIVE_ALERT_ID);
        }
        liveIslandCurrentlyShown = false;
        lastLiveAlertStateKey = "";
    }
}
