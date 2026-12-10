package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Calendar;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;

/** Gates PC updates and preserves device-owned alarm slots. */
final class PcScheduleGate {
    private static final String PREFS = "dayrhythm_pc_schedule_gate";
    private static final String KEY_APPLIED = "lastScheduledAlarmsUpdateMs";
    private static final String KEY_LOCAL = "lastLocalBatchMs";

    private PcScheduleGate() {
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /** Records that the phone's own page just sent a batch. */
    static void markLocalBatch(Context context) {
        prefs(context).edit().putLong(KEY_LOCAL, System.currentTimeMillis()).apply();
    }

    /**
     * True only for a document newer than the last applied one and the latest local batch, and written
     * today (device zone). An accepted timestamp is remembered, so call this once, right before applying.
     */
    static synchronized boolean accept(Context context, long updatedAtMs) {
        SharedPreferences p = prefs(context);
        if (updatedAtMs <= p.getLong(KEY_APPLIED, 0L)
                || updatedAtMs <= p.getLong(KEY_LOCAL, 0L)
                || updatedAtMs < startOfTodayMs()) {
            return false;
        }
        p.edit().putLong(KEY_APPLIED, updatedAtMs).apply();
        return true;
    }

    /** True once the phone's own page sent a batch today: its habit alarms then outrank the PC's. */
    static boolean phoneOwnsHabits(Context context) {
        return prefs(context).getLong(KEY_LOCAL, 0L) >= startOfTodayMs();
    }

    static JSONArray mergePhonePrayers(Context context, JSONArray incoming, String cachedJson,
            long nowMs, int maxItems) throws JSONException {
        if (prefs(context).getLong(KEY_LOCAL, 0L) == 0L) return incoming;

        // A local batch without its device-owned slots is authoritative too.
        Map<String, JSONObject> selected = new LinkedHashMap<>();
        JSONArray cached = new JSONArray(cachedJson);
        boolean habits = phoneOwnsHabits(context);
        appendUpcoming(selected, cached, true, habits, nowMs, maxItems);
        appendUpcoming(selected, incoming, false, habits, nowMs, maxItems);
        List<JSONObject> merged = new ArrayList<>(selected.values());
        merged.sort(Comparator.comparingLong(item -> item.optLong("triggerAtMs")));
        return new JSONArray(merged);
    }

    private static void appendUpcoming(Map<String, JSONObject> output, JSONArray alarms, boolean phone,
            boolean habits, long nowMs, int maxItems) {
        for (int i = 0; i < alarms.length() && output.size() < maxItems; i++) {
            JSONObject item = alarms.optJSONObject(i);
            if (item == null || item.optLong("triggerAtMs") <= nowMs) continue;
            String kind = item.optString("kind");
            boolean phoneOwnsSlot = "prayer".equals(kind) || (habits
                    && ("habit".equals(kind) || item.optString("id").startsWith("sunlight_")));
            if (phone == phoneOwnsSlot) {
                output.putIfAbsent(item.optString("id", "alarm_" + i), item);
            }
        }
    }

    private static long startOfTodayMs() {
        Calendar day = Calendar.getInstance();
        day.set(Calendar.HOUR_OF_DAY, 0);
        day.set(Calendar.MINUTE, 0);
        day.set(Calendar.SECOND, 0);
        day.set(Calendar.MILLISECOND, 0);
        return day.getTimeInMillis();
    }
}
