package app.dayrhythm.mobile;

import java.util.Locale;
import java.util.regex.Pattern;

/**
 * One item name per notification. Mirrors src/components/alertNameDedupe.ts.
 * The key drops emoji, bidi marks, "(clock)" and "· 6:00 م" tails, "التالي:/الآن:/منبه/جرعة" tags and punctuation.
 */
final class AlertNames {
    private static final Pattern INVISIBLE = Pattern.compile("[\\u2066-\\u2069\\u200E\\u200F\\uFE0F\\u200D]");
    private static final Pattern CLOCK_TAIL = Pattern.compile(
            "\\s*(?:\\([^)]*\\)|[·\\-–—|]?\\s*\\d{1,2}:\\d{2}\\s*(?:[صم]|[aApP]\\.?[mM]\\.?)?)\\s*$");
    private static final Pattern LEAD_TAG = Pattern.compile(
            "^(?:(?:التالي|الآن|الان|موعد الجرعة|تذكير متابعة)\\s*:\\s*|(?:منبه|جرعة)\\s+)");
    private static final Pattern LEAD_JUNK = Pattern.compile("^[^\\p{L}\\p{N}]+");
    private static final Pattern NON_WORD = Pattern.compile("[^\\p{L}\\p{N}]+");

    private AlertNames() {}

    static String key(String text) {
        if (text == null) return "";
        String s = INVISIBLE.matcher(text).replaceAll("").trim();
        for (int i = 0; i < 3; i++) {
            String next = LEAD_TAG.matcher(LEAD_JUNK.matcher(CLOCK_TAIL.matcher(s).replaceFirst("")).replaceFirst("")).replaceFirst("");
            if (next.equals(s)) break;
            s = next;
        }
        return NON_WORD.matcher(s).replaceAll(" ").trim().toLowerCase(Locale.ROOT);
    }

    static boolean same(String a, String b) {
        String ka = key(a);
        return !ka.isEmpty() && ka.equals(key(b));
    }

    /** Equal, or one whole-word phrase sits inside the other ("منبه الاستيقاظ" in "منبه الاستيقاظ والسحور"). */
    static boolean within(String label, String title) {
        String kl = key(label);
        String kt = key(title);
        if (kl.isEmpty() || kt.isEmpty()) return false;
        return (" " + kt + " ").contains(" " + kl + " ") || (" " + kl + " ").contains(" " + kt + " ");
    }

    /** Body lines that do not merely restate the title (even as "الاسم · 6:00 م"); empty when nothing is left. */
    static String withoutEcho(String body, String title) {
        if (body == null) return "";
        StringBuilder out = new StringBuilder();
        for (String line : body.split("\n")) {
            String t = line.trim();
            if (t.isEmpty() || same(t, title)) continue;
            if (out.length() > 0) out.append('\n');
            out.append(t);
        }
        return out.toString();
    }
}
