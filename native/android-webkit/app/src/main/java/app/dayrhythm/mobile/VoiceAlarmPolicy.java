package app.dayrhythm.mobile;

import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Pattern;

/** Shared pre-mic and command checks. Callers must also verify the live alert. */
public final class VoiceAlarmPolicy {
    private static final Pattern MARKS = Pattern.compile("[\\p{M}\\p{Cf}ـ]");
    private static final Pattern MEDICINE = Pattern.compile(
            "💊|💉|🩹|دوا(?!م)|ادوي|علاج|جرع|حبوب|حباي|حقن|كبسول|انسولين|برشام|فيتامين"
            + "|حب[ةه]|حبتين|حبتان|مضاد\\s*حيو|قطر[ةه]|مرهم|بخاخ|مسكن|شراب\\s*(?:ال)?كح|روشت[ةه]|تداوي"
            + "|اقراص|قطرات|لبوس|تحاميل|محلول|كورتيزون|تطعيم|لقاح"
            // Whole words only, so «نقطة تجمع» and «قرصان» stay allowed.
            + "|(?<!\\p{L})[وفبكل]{0,3}(?:ال)?(?:قرص(?:ين)?|نقط|شراب)(?!\\p{L})"
            + "|نقط[ةه]\\s*(?:في\\s*)?(?:ال)?(?:عين|انف|اذن|ودن)"
            + "|(?<![a-z])(?:eye\\s*drops?|ear\\s*drops?|nasal\\s*(?:drops?|sprays?)|syrups?|vaccines?|ointments?"
            + "|suppositor(?:y|ies))(?![a-z])"
            + "|(?<![a-z])(?:meds?|medications?|medicines?|treatments?|doses?|dosage|pills?"
            + "|antibiotics?|inhalers?|capsules?|tablets?|insulin|injections?|vitamins?)(?![a-z])");

    private VoiceAlarmPolicy() {}

    public static boolean isVoiceEligible(String alarmType, String title, boolean silentOrVibrateOnly) {
        if (silentOrVibrateOnly || alarmType == null || title == null || title.trim().isEmpty()) return false;
        return switch (alarmType) {
            case "water", "prayer", "fajr", "event", "calendar", "meeting_event", "task", "habit",
                    "walk_health", "deep_work", "focus_work", "pomodoro", "sleep_suhoor", "sunlight",
                    "charge" -> !mentionsMedicine(title);
            default -> false;
        };
    }

    static boolean mentionsMedicine(String title) {
        if (title == null) return false;
        String normalized = Normalizer.normalize(title, Normalizer.Form.NFKD).toLowerCase(Locale.ROOT);
        return MEDICINE.matcher(MARKS.matcher(normalized).replaceAll("")).find();
    }

    public static boolean isVoiceCommandAllowed(String alarmType, String title,
            boolean silentOrVibrateOnly, String command) {
        if (command == null || !isVoiceEligible(alarmType, title, silentOrVibrateOnly)) return false;
        return switch (command) {
            case "done", "snooze", "dismiss", "تم", "تأجيل", "إلغاء" -> true;
            default -> false;
        };
    }

    static boolean hasMedicationMarker(String alarmId, String key, String medicationId,
            String doseTime, String family) {
        return (medicationId != null && !medicationId.isEmpty()) || (doseTime != null && !doseTime.isEmpty())
                || (family != null && ("medication".equalsIgnoreCase(family.trim()) || "med".equalsIgnoreCase(family.trim())))
                || medicationIdPrefix(alarmId) || medicationIdPrefix(key);
    }

    private static boolean medicationIdPrefix(String id) {
        if (id == null) return false;
        String lower = id.trim().toLowerCase(Locale.ROOT);
        return lower.startsWith("med_") || lower.startsWith("medication_");
    }
}
