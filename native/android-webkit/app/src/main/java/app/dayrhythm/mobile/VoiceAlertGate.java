package app.dayrhythm.mobile;

import android.content.Context;
import android.content.Intent;

import java.util.function.Predicate;

import static app.dayrhythm.mobile.ReminderAlarmReceiver.*;

/** Both the diagnostic mic and voice dispatch must match a live, audible alert. */
final class VoiceAlertGate {
    private VoiceAlertGate() {}

    static long remainingMs(long fired, long now) {
        if (fired <= 0 || now < fired) return 0;
        return Math.max(0L, 60_000L - (now - fired));
    }

    static boolean allowed(AlertIdentity id, String title, String body, String dose, String family,
            boolean muted, Predicate<String> vibrateOnly, String command) {
        if (muted || VoiceAlarmPolicy.hasMedicationMarker(id.alertId, id.occurrenceKey, id.medicationId, dose, family)
                || VoiceAlarmPolicy.mentionsMedicine(body)) return false;
        String resolved = VibrateFamilies.resolve(id.kind, family, id.alertId, id.occurrenceKey, title);
        boolean quiet = vibrateOnly.test(resolved);
        return command == null ? VoiceAlarmPolicy.isVoiceEligible(id.kind, title, quiet)
                : VoiceAlarmPolicy.isVoiceCommandAllowed(id.kind, title, quiet, command);
    }

    /** Null command means mic check. Zero means buttons only. */
    static long eligibleFireTime(Context context, Intent intent, String command) {
        try {
            if (context == null || intent == null || !intent.hasExtra(EXTRA_NOTIF_ID)) return 0;
            int notifId = intent.getIntExtra(EXTRA_NOTIF_ID, -1);
            String fusion = intent.getStringExtra(EXTRA_FUSION);
            if (fusion == null) fusion = "";
            AlertIdentity id = new AlertIdentity(QuickActionProcessor.fusionOccurrenceKey(fusion),
                    intent.getStringExtra(EXTRA_ALARM_ID), intent.getStringExtra(EXTRA_KIND),
                    intent.getStringExtra(EXTRA_MED_ID));
            boolean muted = QuickActionProcessor.fusionMuted(fusion)
                    || SilencePolicy.isBedtime(id.alertId, id.occurrenceKey)
                    || SilencePolicy.silences(context, id.kind, id.alertId, fusion)
                    || QuickActionProcessor.fusionMuted(SilencePolicy.nightFusion(context, id.kind, id.alertId, fusion));
            if (!allowed(id, intent.getStringExtra(EXTRA_TITLE), intent.getStringExtra(EXTRA_BODY),
                    intent.getStringExtra(EXTRA_DOSE_TIME), QuickActionProcessor.soundFamilyFrom(fusion),
                    muted, family -> SilencePolicy.vibrateOnly(context, family), command)) return 0;

            for (ActiveAlertStore.Entry entry : ActiveAlertStore.all(context)) {
                AlertIdentity live = entry.identity;
                if (entry.notifId == notifId && live.medicationId.isEmpty() && live.kind.equals(id.kind)
                        && live.alertId.equals(id.alertId) && live.occurrenceKey.equals(id.occurrenceKey)
                        && remainingMs(entry.firedAtMs, System.currentTimeMillis()) > 0) return entry.firedAtMs;
            }
        } catch (RuntimeException ignored) {
            // Unreadable state cannot establish eligibility.
        }
        return 0;
    }
}
