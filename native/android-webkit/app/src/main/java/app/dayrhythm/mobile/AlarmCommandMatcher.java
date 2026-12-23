package app.dayrhythm.mobile;

import app.dayrhythm.mobile.AlarmVoiceCommand.Action;

import java.util.HashSet;
import java.util.Set;

/** Transcript rules shared with the Windows alarm command matcher. */
final class AlarmCommandMatcher {
    private static final Set<String> SNOOZE = normalizedWords(
            "تأجيل", "أجل", "أجله", "أجلها", "غفوة", "شوية", "كمان", "snooze");
    private static final Set<String> DISMISS = normalizedWords(
            "إيقاف", "وقف", "وقفه", "أوقف", "أوقفه", "اقفل", "اقفله", "قفل", "اسكت", "إلغاء",
            "stop", "dismiss");
    private static final Set<String> DONE = normalizedWords(
            "خلصت", "خلصتها", "خلصته", "عملتها", "شربت", "شربتها", "شربته", "صحيت", "تم", "done");
    private static final Set<String> BLOCKERS = normalizedWords(
            "مش", "مو", "ما", "لا", "لم", "لن", "لسه", "لسا", "بلاش", "not", "no", "don't", "dont",
            "هل", "ليه", "امتى", "ازاي");

    private AlarmCommandMatcher() {}

    /** Returns null when the transcript does not identify a single safe action. */
    static Action matchTranscript(String transcript) {
        if (transcript == null || transcript.indexOf('?') >= 0 || transcript.indexOf('؟') >= 0) {
            return null;
        }

        Action match = null;
        for (String word : normalize(transcript).split(" ")) {
            // Egyptian joined negation, e.g. ماخلصتش.
            boolean joinedNegation = word.length() > 3 && word.startsWith("ما") && word.endsWith("ش");
            if (joinedNegation || BLOCKERS.contains(word)) return null;

            Action action = matchWord(word);
            if (action == null) continue;
            if (match != null && match != action) return null;
            match = action;
        }
        return match;
    }

    private static Action matchWord(String word) {
        if (SNOOZE.contains(word)) return Action.SNOOZE;
        if (DISMISS.contains(word)) return Action.DISMISS;
        if (DONE.contains(word)) return Action.DONE;
        return null;
    }

    private static Set<String> normalizedWords(String... words) {
        Set<String> normalized = new HashSet<>();
        for (String word : words) normalized.add(normalize(word));
        return normalized;
    }

    private static String normalize(String text) {
        StringBuilder normalized = new StringBuilder(text.length());
        for (int i = 0; i < text.length(); i++) {
            char raw = text.charAt(i);
            // Tashkeel, dagger alef, tatweel and apostrophes disappear within words.
            if ((raw >= '\u064B' && raw <= '\u065F') || raw == '\u0670' || raw == '\u0640'
                    || raw == '\'' || raw == '\u2019') continue;

            char letter = switch (raw) {
                case 'أ', 'إ', 'آ' -> 'ا';
                case 'ة' -> 'ه';
                case 'ى' -> 'ي';
                // Windows invariant casing leaves dotted capital I intact.
                case '\u0130' -> raw;
                default -> Character.toLowerCase(raw);
            };
            int length = normalized.length();
            if (Character.isLetterOrDigit(letter)) normalized.append(letter);
            else if (length > 0 && normalized.charAt(length - 1) != ' ') normalized.append(' ');
        }
        return normalized.toString().trim();
    }
}
