package app.dayrhythm.mobile;

import java.text.Normalizer;
import java.util.Locale;
import java.util.Set;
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

    /**
     * Common brand and generic names, for alerts titled with the drug alone. Whole words, so «كونكورد» stays allowed.
     * Arabic is matched after marks are stripped: write bare «ا», never «أ» or «إ».
     */
    private static final Pattern DRUG_NAME = Pattern.compile(
            "(?<!\\p{L})[وفبكل]{0,3}(?:ال)?(?:با?نادول|با?راسيتامول|باراستامول|اوجمنتين|كونكور|جلوكوفاج|اسبي?رين"
            + "|بروفين|كا?تافلام|فولتارين|اوميبرازول|كومتركس|كونجستال|ليبيتور|بلافيكس)(?!\\p{L})"
            + "|(?<![a-z])(?:panadol|paracetamol|augmentin|concor|glucophage|aspirin|brufen|ibuprofen|cataflam"
            + "|voltaren|omeprazole|comtrex|congestal|lipitor|plavix)(?![a-z])");

    /** Words of a medicine's instructions, written the way bare() leaves them. */
    private static final Set<String> EVERYDAY = Set.of(
            "بعد", "قبل", "مع", "كل", "يوم", "يوميا", "صباح", "صباحا", "مساء", "الصبح", "الصباح", "المساء", "الليل",
            "ليلا", "النوم", "الاكل", "الفطار", "الفطور", "الغدا", "الغداء", "العشا", "العشاء", "عند", "اللزوم",
            "after", "before", "with", "and", "the", "for", "daily", "day", "morning", "evening", "night", "bed",
            "meal", "meals", "food", "breakfast", "lunch", "dinner");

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

    private static String bare(String text) {
        String normalized = Normalizer.normalize(text, Normalizer.Form.NFKD).toLowerCase(Locale.ROOT);
        return MARKS.matcher(normalized).replaceAll("");
    }

    /** No current list means buttons only. Match the brand even when stored with a strength or suffix. */
    static boolean matchesPersonalMedicine(String title, String body, Iterable<String> medicines) {
        if (medicines == null) return true;
        String text = bare((title == null ? "" : title) + "\n" + (body == null ? "" : body));
        String compactText = text.replaceAll("[^\\p{L}\\p{N}]", "");
        for (String name : medicines) {
            String drug = bare(name).trim();
            if (drug.isEmpty() || text.contains(drug)) return true;
            String compact = drug.replaceAll("[^\\p{L}\\p{N}]", "");
            if (!compact.isEmpty() && compactText.contains(compact)) return true;
            for (String word : drug.split("[^\\p{L}]+")) {
                // A whole word, so «نقط» is not found in «العينات», and never a word about when or how to take it.
                if (word.length() >= 3 && !EVERYDAY.contains(word) && Pattern.compile(
                        "(?<!\\p{L})[وفبكل]{0,3}(?:ال)?" + word + "(?!\\p{L})").matcher(text).find()) return true;
            }
        }
        return false;
    }

    static boolean mentionsMedicine(String title) {
        if (title == null) return false;
        String bare = bare(title);
        return MEDICINE.matcher(bare).find() || DRUG_NAME.matcher(bare).find();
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
