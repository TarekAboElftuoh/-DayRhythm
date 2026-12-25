package app.dayrhythm.mobile;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.EnumSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.regex.Pattern;


/**
 * Finds تم / إلغاء / تأجيل in recognized text. The whole utterance must be the command: a command word inside
 * a sentence is not an order. Pure Java.
 */
final class ArabicCommandParser {
    /** command is null for NONE and CONFLICT. */
    record Verdict(VoiceCommand command, boolean conflict) {}

    static final Verdict NONE = new Verdict(null, false), CONFLICT = new Verdict(null, true);

    private static final Pattern MARKS = Pattern.compile("[\\p{M}\\p{Cf}ـ]");
    private static final Pattern NOT_WORD = Pattern.compile("[^\\p{L}\\p{N}]+");
    private static final int MAX_WORDS = 4;

    /** Written the way normalize() leaves them. */
    private static final Map<VoiceCommand, Set<String>> WORDS = Map.of(
            VoiceCommand.DONE, Set.of("تم", "تمت", "خلصت", "خلاص"),
            VoiceCommand.DISMISS, Set.of("الغاء", "الغي", "الغا", "كنسل"),
            VoiceCommand.SNOOZE, Set.of("تاجيل", "اجل", "اجلها", "استني"));
    /** Said around a command without changing it. No «من»: «من أجل» is not a snooze. */
    private static final Set<String> FILLER = Set.of("يا", "اه", "ايوه", "طيب", "بقي", "كده", "المنبه", "التنبيه");

    private ArabicCommandParser() {}

    /** Hamza seats, marks, tatweel, final ya and ta marbuta, and punctuation stop mattering. */
    static String normalize(String text) {
        if (text == null) return "";
        // NFKD splits أ إ آ into ا and a mark. ئ becomes ي, and the bare ء stays.
        String bare = MARKS.matcher(Normalizer.normalize(text, Normalizer.Form.NFKD)).replaceAll("");
        String letters = bare.replace('ٱ', 'ا').replace('ى', 'ي').replace('ة', 'ه').toLowerCase(Locale.ROOT);
        return NOT_WORD.matcher(letters).replaceAll(" ").trim();
    }

    /**
     * Recognizer alternatives, best first. When the best one is not a command, the others count only if it is a
     * single word: «ثم» may be a misheard «تم», but «تم افتتاح المحل» is a sentence and «تمام» a longer word.
     */
    static Verdict parse(List<String> alternatives) {
        List<String> texts = new ArrayList<>();
        if (alternatives != null) for (String text : alternatives) {
            String clean = normalize(text);
            if (!clean.isEmpty()) texts.add(clean);
        }
        if (texts.isEmpty()) return NONE;
        String best = texts.get(0);
        if (one(best).equals(NONE) && (best.contains(" ") || startsLikeCommand(best))) return NONE;
        EnumSet<VoiceCommand> found = EnumSet.noneOf(VoiceCommand.class);
        for (String text : texts) {
            Verdict verdict = one(text);
            if (verdict.conflict()) return CONFLICT;
            if (verdict.command() != null) found.add(verdict.command());
        }
        if (found.isEmpty()) return NONE;
        return found.size() > 1 ? CONFLICT : new Verdict(found.iterator().next(), false);
    }

    private static Verdict one(String clean) {
        EnumSet<VoiceCommand> found = EnumSet.noneOf(VoiceCommand.class);
        boolean other = false;
        String[] words = clean.split(" ");
        for (String word : words) {
            VoiceCommand command = command(word);
            if (command != null) found.add(command);
            else other |= !FILLER.contains(word);
        }
        if (found.size() > 1) return CONFLICT;
        return found.isEmpty() || other || words.length > MAX_WORDS ? NONE
                : new Verdict(found.iterator().next(), false);
    }

    private static boolean startsLikeCommand(String word) {
        return WORDS.values().stream().flatMap(Set::stream).anyMatch(word::startsWith);
    }

    private static VoiceCommand command(String word) {
        for (Map.Entry<VoiceCommand, Set<String>> family : WORDS.entrySet()) {
            if (family.getValue().contains(word)) return family.getKey();
        }
        return null;
    }
}
