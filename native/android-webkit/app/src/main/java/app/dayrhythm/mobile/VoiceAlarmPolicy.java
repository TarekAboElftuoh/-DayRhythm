package app.dayrhythm.mobile;

import java.text.Normalizer;
import java.util.Locale;
import java.util.regex.Pattern;

/** Shared pre-mic and command checks. Callers must also verify the live alert. */
public final class VoiceAlarmPolicy {
    private static final Pattern MARKS = Pattern.compile("[\\p{M}\\p{Cf}ـ]");
    private static final Pattern MEDICINE = Pattern.compile(
            "💊|💉|🩹|دوا(?!م)|ادوي|علاج|جرع|حبوب|حباي|حقن|كبسول|انسولين|برشام|فيتامين"
            + "|(?<![a-z])(?:meds?|medications?|medicines?|treatments?|doses?|dosage|pills?"
            + "|capsules?|tablets?|insulin|injections?|vitamins?)(?![a-z])");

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

    private static boolean mentionsMedicine(String title) {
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
                || "medication".equalsIgnoreCase(family)
                || (alarmId != null && alarmId.startsWith("med_")) || (key != null && key.startsWith("med_"));
    }
}
