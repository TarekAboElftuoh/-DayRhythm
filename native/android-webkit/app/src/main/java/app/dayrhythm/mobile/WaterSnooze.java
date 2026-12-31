package app.dayrhythm.mobile;

import android.content.Context;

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

    /** True when the page's new widget snapshot shows more cups than the stored one, for the same day. */
    static boolean cupLogged(JSONObject before, String snapshotJson) {
        if (before == null || snapshotJson == null) return false;
        try {
            JSONObject old = before.optJSONObject("hydration");
            JSONObject next = new JSONObject(snapshotJson).optJSONObject("hydration");
            if (old == null || next == null) return false;
            String day = next.optString("dateIso");
            return !day.isEmpty() && day.equals(old.optString("dateIso")) && next.optInt("count") > old.optInt("count");
        } catch (JSONException invalid) {
            return false;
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
