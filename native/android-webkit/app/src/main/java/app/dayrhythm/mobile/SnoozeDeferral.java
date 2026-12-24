package app.dayrhythm.mobile;

import org.json.JSONException;
import org.json.JSONObject;

/** Tells the page how long the user deferred an item, so it can move that item on today's grid. */
final class SnoozeDeferral {
    /** Text, because the page rejects queue rows with unknown numeric fields. */
    static final String MINUTES = "deferMinutes";

    private SnoozeDeferral() {
    }

    /** The alert's own ids plus the minutes. Empty for a repeat the user did not ask for: it must not move anything. */
    static String payload(String fusionJson, int minutes, boolean localOnly) {
        if (localOnly || minutes <= 0) return "";
        try {
            JSONObject ids = fusionJson == null || fusionJson.isEmpty() ? new JSONObject() : new JSONObject(fusionJson);
            return ids.put(MINUTES, String.valueOf(minutes)).toString();
        } catch (JSONException invalid) {
            return "";
        }
    }
}
