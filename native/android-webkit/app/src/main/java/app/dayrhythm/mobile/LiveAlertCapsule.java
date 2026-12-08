package app.dayrhythm.mobile;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Bundle;
import android.util.Log;

import java.lang.reflect.Method;
import java.util.Locale;

import static app.dayrhythm.mobile.LiveStatusText.*;

/** OxygenOS Live Alerts capsule (promoted ongoing notification, ID 1002). */
final class LiveAlertCapsule {
    private static final String TAG = DayRhythmSyncService.TAG;
    private static final int NOTIF_LIVE_ALERT_ID = 1002;

    private final DayRhythmSyncService service;
    private boolean liveIslandCurrentlyShown = false;
    private boolean showingCountdown = false;
    private String lastLiveAlertStateKey = "";

    LiveAlertCapsule(DayRhythmSyncService service) {
        this.service = service;
    }

    private static void applyPlatformLiveAlertFlags(
            Notification.Builder nb,
            Bundle extras,
            boolean shouldPromote,
            String shortPillText,
            int accentColor
    ) {
        if (shouldPromote) {
            String safeChip = shortPillText != null ? shortPillText.trim() : "";
            extras.putBoolean("android.requestPromotedOngoing", true);
            extras.putBoolean("android.promotedOngoing", true);
            extras.putBoolean("oplus.live_alert.enable", true);
            extras.putBoolean("oplus.livealert.enable", true);
            extras.putInt("oplus.live_alert_state", 1);
            extras.putInt("oplus.live_alert.color", accentColor);
            extras.putInt("oplus.live_alert.bg_color", accentColor);
            extras.putInt("oplus.live_alert.accent_color", accentColor);
            if (!safeChip.isEmpty()) {
                extras.putString("android.shortCriticalText", safeChip);
                extras.putCharSequence("android.shortCriticalText", safeChip);
                extras.putString("oplus.live_alert.text", safeChip);
                extras.putString("oplus.live_alert.title", safeChip);
            }
            try {
                Method mReq = Notification.Builder.class.getMethod("setRequestPromotedOngoing", boolean.class);
                mReq.invoke(nb, true);
            } catch (Throwable t) {
                Log.w(TAG, "setRequestPromotedOngoing(true) unavailable", t);
            }
            if (!safeChip.isEmpty()) {
                try {
                    Method mShort = Notification.Builder.class.getMethod("setShortCriticalText", CharSequence.class);
                    mShort.invoke(nb, safeChip);
                } catch (Throwable t) {
                    Log.w(TAG, "setShortCriticalText unavailable", t);
                }
            }
        } else {
            extras.putBoolean("android.requestPromotedOngoing", false);
            extras.putBoolean("oplus.live_alert.enable", false);
            extras.putBoolean("oplus.livealert.enable", false);
            try {
                Method mReq = Notification.Builder.class.getMethod("setRequestPromotedOngoing", boolean.class);
                mReq.invoke(nb, false);
            } catch (Throwable t) {
                Log.w(TAG, "setRequestPromotedOngoing(false) unavailable", t);
            }
        }
    }

    void refresh() {
        NotificationManager nm = (NotificationManager) service.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        LiveState s = service.state;
        BatteryChargeMonitor b = service.battery;
        long nowMs = System.currentTimeMillis();
        long remainingMs = s.liveTargetEpochMs - nowMs;
        Long explicitTagSec = parseLeadTagSeconds(s.liveTitle);
        if (explicitTagSec == null) {
            explicitTagSec = parseLeadTagSeconds(s.liveStatusLabel);
        }
        boolean hasUpcoming = remainingMs > 0L;
        long leadWindowMs = s.getEffectiveLeadWindowMs();
        boolean inLeadWindow = s.liveAlertsEnabled && hasUpcoming && (
                s.liveAlertsAlwaysOn ||
                (explicitTagSec != null ? remainingMs <= explicitTagSec * 1000L : remainingMs <= leadWindowMs)
        );
        boolean isChargingNow = b.lastBroadcastCharging && b.lastBroadcastBatteryLevel >= 0;
        boolean chargePromote = s.liveAlertsEnabled && s.liveAlertsShowCharging && isChargingNow;

        // A promoted Live Alert posted while the primary alarm notification is up steals its
        // heads-up slot on OxygenOS — stand down for that alert's 60s active window.
        boolean primaryAlertActive = nowMs - ReminderAlarmReceiver.lastPrimaryAlertPostedMs < 60_000L;
        if ((!inLeadWindow && !chargePromote) || primaryAlertActive) {
            if (liveIslandCurrentlyShown || !lastLiveAlertStateKey.isEmpty()) {
                cancel();
            }
            return;
        }

        String capsuleEmoji;
        String compactPill;
        int accentColor;
        String iconKind;
        long countdownTargetMs = 0L;

        if (inLeadWindow) {
            capsuleEmoji = sanitizeEmojis(s.liveEmoji, 1);
            if (capsuleEmoji.isEmpty()) capsuleEmoji = "📅";
            compactPill = capsuleEmoji + " " + formatNumericCountdown(remainingMs);
            accentColor = resolveEmojiAccentColor(capsuleEmoji);
            iconKind = s.liveKind;
            countdownTargetMs = s.liveTargetEpochMs;
        } else {
            capsuleEmoji = b.lastBroadcastBatteryLevel >= b.lastBroadcastLimit ? "🔋" : "⚡";
            compactPill = capsuleEmoji + " " + b.lastBroadcastBatteryLevel + "%";
            accentColor = resolveEmojiAccentColor(capsuleEmoji);
            iconKind = "charge";
        }
        showingCountdown = inLeadWindow;

        String nextKey = countdownTargetMs + "|" + chargePromote
                + "|" + compactPill + "|" + accentColor + "|" + iconKind;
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

        Bundle liveExtras = new Bundle();
        Notification.Builder builder = new Notification.Builder(service, DayRhythmSyncService.CHANNEL_LIVE_ALERTS)
                .setSmallIcon(getSmallIconForKind(iconKind))
                .setOngoing(true)
                .setOnlyAlertOnce(true)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(pi)
                // Emoji + countdown only: no text/subtext/style/actions/progress → nothing to expand.
                .setContentTitle(compactPill)
                .setContentText(null)
                .setSubText(null)
                .setStyle(null)
                .setShowWhen(inLeadWindow)
                .setColor(accentColor)
                .setCategory(inLeadWindow ? Notification.CATEGORY_EVENT : Notification.CATEGORY_PROGRESS);

        if (inLeadWindow) {
            builder.setWhen(countdownTargetMs)
                    .setUsesChronometer(true)
                    .setChronometerCountDown(true);
        }

        applyPlatformLiveAlertFlags(builder, liveExtras, true, compactPill, accentColor);
        builder.addExtras(liveExtras);

        try {
            nm.notify(NOTIF_LIVE_ALERT_ID, builder.build());
            liveIslandCurrentlyShown = true;
            lastLiveAlertStateKey = nextKey;
        } catch (SecurityException e) {
            Log.w(TAG, "live alert notification blocked", e);
        }
    }

    boolean isShowingCountdown() {
        return showingCountdown;
    }

    private static String formatNumericCountdown(long remainingMs) {
        long totalSeconds = remainingMs > 0L ? 1L + (remainingMs - 1L) / 1_000L : 0L;
        if (totalSeconds >= 3600L) {
            long hours = totalSeconds / 3600L;
            long minutes = (totalSeconds % 3600L) / 60L;
            long seconds = totalSeconds % 60L;
            return String.format(Locale.US, "%d:%02d:%02d", hours, minutes, seconds);
        }
        if (totalSeconds >= 60L) {
            long minutes = totalSeconds / 60L;
            long seconds = totalSeconds % 60L;
            return String.format(Locale.US, "%d:%02d", minutes, seconds);
        }
        return String.format(Locale.US, "%d", totalSeconds);
    }

    void cancel() {
        NotificationManager nm = (NotificationManager) service.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null) {
            nm.cancel(NOTIF_LIVE_ALERT_ID);
        }
        liveIslandCurrentlyShown = false;
        showingCountdown = false;
        lastLiveAlertStateKey = "";
    }
}
