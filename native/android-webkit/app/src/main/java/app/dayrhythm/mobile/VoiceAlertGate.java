package app.dayrhythm.mobile;

import android.content.Context;
import android.content.Intent;

import java.util.function.Predicate;

import static app.dayrhythm.mobile.ReminderAlarmReceiver.*;

/** Both the diagnostic mic and voice dispatch must match a live alert that no quiet time covers. The Alert Slider never blocks voice. */
final class VoiceAlertGate {
    private VoiceAlertGate() {}

    // Account-scoped preferences cleared on sign-out. Never copy these names to direct boot.
    private static volatile boolean medicationWriteFailed;
    private static final String MED_NAMES = "voice_medication_names";

    static void saveMedicationNames(Context context, Object payload) {
        java.util.Set<String> names = null;
        if (payload instanceof org.json.JSONArray array) {
            names = new java.util.HashSet<>();
            for (int i = 0; i < array.length(); i++) {
                if (!(array.opt(i) instanceof String name) || name.trim().isEmpty()) {
                    names = null;
                    break;
                }
                names.add(name);
            }
        }
        try {
            WidgetStore.prefs(context).edit().putStringSet(MED_NAMES, names).apply();
            medicationWriteFailed = false;
        } catch (RuntimeException unavailable) {
            // Never abort alarm scheduling over an optional voice capability.
            medicationWriteFailed = true;
        }
    }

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

    /** Names a refusal that allowed() already made. It never decides anything. */
    static VoiceExit reason(AlertIdentity id, String title, String body, String dose, String family,
            boolean muted, Predicate<String> vibrateOnly) {
        if ("medication".equals(id.kind)
                || VoiceAlarmPolicy.hasMedicationMarker(id.alertId, id.occurrenceKey, id.medicationId, dose, family)
                || VoiceAlarmPolicy.mentionsMedicine(title) || VoiceAlarmPolicy.mentionsMedicine(body)) return VoiceExit.MEDICINE;
        if (muted) return VoiceExit.MUTED;
        return vibrateOnly.test(VibrateFamilies.resolve(id.kind, family, id.alertId, id.occurrenceKey, title))
                ? VoiceExit.VIBRATE : VoiceExit.KIND;
    }

    /** fired is 0 for buttons only, and then exit says why. */
    record Verdict(long fired, VoiceExit exit) {}

    private static Verdict no(VoiceExit why) {
        return new Verdict(0, why);
    }

    /** Null command means mic check. Zero means buttons only. */
    static long eligibleFireTime(Context context, Intent intent, String command) {
        return check(context, intent, command).fired();
    }

    static Verdict check(Context context, Intent intent, String command) {
        try {
            if (context == null || intent == null || !intent.hasExtra(EXTRA_NOTIF_ID)) return no(VoiceExit.NO_ALERT);
            int notifId = intent.getIntExtra(EXTRA_NOTIF_ID, -1);
            String fusion = intent.getStringExtra(EXTRA_FUSION);
            if (fusion == null) fusion = "";
            AlertIdentity id = new AlertIdentity(QuickActionProcessor.fusionOccurrenceKey(fusion),
                    intent.getStringExtra(EXTRA_ALARM_ID), intent.getStringExtra(EXTRA_KIND),
                    intent.getStringExtra(EXTRA_MED_ID));
            boolean muted = QuickActionProcessor.fusionMuted(fusion)
                    || SilencePolicy.isBedtime(id.alertId, id.occurrenceKey)
                    || SilencePolicy.silencesVoice(context, id.kind, id.alertId, fusion)
                    || QuickActionProcessor.fusionMuted(SilencePolicy.nightFusion(context, id.kind, id.alertId, fusion));
            String title = intent.getStringExtra(EXTRA_TITLE), body = intent.getStringExtra(EXTRA_BODY);
            if (medicationWriteFailed || VoiceAlarmPolicy.matchesPersonalMedicine(title, body, WidgetStore.prefs(context).getStringSet(MED_NAMES, null)))
                return no(VoiceExit.MEDICINE);
            String dose = intent.getStringExtra(EXTRA_DOSE_TIME), family = QuickActionProcessor.soundFamilyFrom(fusion);
            Predicate<String> vibrateOnly = name -> SilencePolicy.quietsVoice(context);
            if (!allowed(id, title, body, dose, family, muted, vibrateOnly, command))
                return no(reason(id, title, body, dose, family, muted, vibrateOnly));

            VoiceExit missing = VoiceExit.NO_ALERT;
            for (ActiveAlertStore.Entry entry : ActiveAlertStore.all(context)) {
                AlertIdentity live = entry.identity;
                if (entry.notifId == notifId && live.medicationId.isEmpty() && live.kind.equals(id.kind)
                        && live.alertId.equals(id.alertId) && live.occurrenceKey.equals(id.occurrenceKey)) {
                    if (remainingMs(entry.firedAtMs, System.currentTimeMillis()) > 0) return new Verdict(entry.firedAtMs, null);
                    missing = VoiceExit.EXPIRED;
                }
            }
            return no(missing);
        } catch (RuntimeException ignored) {
            // Unreadable state cannot establish eligibility.
            return no(VoiceExit.ERROR);
        }
    }
}
