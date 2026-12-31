package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONException;
import org.json.JSONObject;

import java.util.function.Predicate;

/**
 * A snoozed water alert lives until a cup is logged. A schedule refresh leaves every past cup out of its
 * batch, so for water "not in the batch" does not mean the user answered it.
 */
final class WaterSnooze {
    private WaterSnooze() {
    }

    /** The batch's stale rule as it applies to snoozes: it never drops a water repeat. */
    static Predicate<String> keeping(Predicate<String> stale) {
        return id -> (id == null || !id.startsWith("water_")) && stale.test(id);
    }

    /**
     * Records the page's cup count and says whether it is a new high for its day. A count that dips and
     * comes back (a slow load, an undo) is not a new cup.
     */
    static boolean onSnapshot(Context context, JSONObject before, String snapshotJson) {
        JSONObject next = hydration(snapshotJson);
        if (next == null) return false;
        String day = next.optString("dateIso");
        int count = next.optInt("count");
        SharedPreferences marks = context.getSharedPreferences("dayrhythm_water", Context.MODE_PRIVATE);
        int seen = highest(marks.getString("day", ""), marks.getInt("cups", -1), before, day);
        marks.edit().putString("day", day).putInt("cups", Math.max(seen, count)).apply();
        return seen >= 0 && count > seen;
    }

    /** Most cups already seen for {@code day}, from the mark or the stored snapshot; -1 when unknown. */
    static int highest(String markDay, int mark, JSONObject before, String day) {
        int seen = day.equals(markDay) ? mark : -1;
        JSONObject old = before == null ? null : before.optJSONObject("hydration");
        if (old != null && day.equals(old.optString("dateIso"))) seen = Math.max(seen, old.optInt("count"));
        return seen;
    }

    private static JSONObject hydration(String snapshotJson) {
        try {
            JSONObject hydration = new JSONObject(String.valueOf(snapshotJson)).optJSONObject("hydration");
            return hydration == null || hydration.optString("dateIso").isEmpty() ? null : hydration;
        } catch (JSONException invalid) {
            return null;
        }
    }

    static void cancel(Context context) {
        Context app = context.getApplicationContext();
        AlarmWork.run(() -> {
            synchronized (ExactAlarmScheduler.class) {
                SnoozeStore.cancelMatching(app, "", "", "water_confirmed", System.currentTimeMillis());
            }
        });
    }
}
