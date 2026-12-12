package app.dayrhythm.mobile;

import android.util.JsonReader;
import android.util.JsonToken;

import java.io.IOException;
import java.io.StringReader;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.regex.Pattern;

/** SoundFamily from soundRegistry.ts plus the Fajr policy key (same audio as prayer). */
final class VibrateFamilies {
    /** D1: a linked slider on Vibrate silences every family, wake and Fajr too, unless picked. */
    static final Set<String> DEFAULTS = new HashSet<>();
    private static final Set<String> ALLOWED = new HashSet<>(Arrays.asList(
            "prayer", "water", "medication", "sleep", "wake", "sunrise", "noon_sun", "sunset",
            "sunlight_end", "movement", "habit_done", "focus", "pomodoro", "meal", "meeting",
            "charge", "urgent", "snooze", "general", "fajr"));
    private static final Pattern FAJR = Pattern.compile("(?i)(?:^|[^a-z0-9])fajr(?:$|[^a-z0-9])");
    private static final Pattern WAKE = Pattern.compile("^(?:wake|suhoor|sleep_nap_wake)_");

    private VibrateFamilies() {}

    static Set<String> parse(String json) {
        if (json == null || json.length() > 8192) return DEFAULTS;
        Set<String> selected = new HashSet<>();
        try (JsonReader reader = new JsonReader(new StringReader(json))) {
            reader.setLenient(false);
            reader.beginArray();
            while (reader.hasNext()) {
                if (reader.peek() != JsonToken.STRING) return DEFAULTS;
                String key = reader.nextString();
                if (ALLOWED.contains(key)) selected.add(key);
            }
            reader.endArray();
            return reader.peek() == JsonToken.END_DOCUMENT ? selected : DEFAULTS;
        } catch (IOException | RuntimeException invalid) {
            return DEFAULTS;
        }
    }

    static boolean isWakeId(String id, String occurrence) {
        return WAKE.matcher(String.valueOf(id)).find() || WAKE.matcher(String.valueOf(occurrence)).find();
    }

    static String resolve(String kind, String family, String id, String occurrence, String title) {
        String canonical = AlarmSoundCatalog.familyFor(kind, family);
        if ("fajr".equals(kind) || "fajr".equals(canonical)) return "fajr";
        if ("prayer".equals(kind) && "prayer".equals(canonical)) {
            if (FAJR.matcher(String.valueOf(id)).find() || FAJR.matcher(String.valueOf(occurrence)).find()
                    || (title != null && (title.contains("الفجر") || FAJR.matcher(title).find()))) return "fajr";
        }
        if (isWakeId(id, occurrence)) return "wake";
        return canonical;
    }
}
