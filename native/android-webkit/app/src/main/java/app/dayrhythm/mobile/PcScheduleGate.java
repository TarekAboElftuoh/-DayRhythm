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
        if (!newer(updatedAtMs, p.getLong(KEY_APPLIED, 0L), p.getLong(KEY_LOCAL, 0L),
                System.currentTimeMillis(), startOfTodayMs())) {
            return false;
        }
        p.edit().putLong(KEY_APPLIED, updatedAtMs).apply();
        return true;
    }

    private static final long CLOCK_SKEW_MS = 5 * 60_000L;

    static boolean newer(long updatedAtMs, long appliedMs, long localMs, long nowMs, long todayMs) {
        long latest = nowMs + CLOCK_SKEW_MS;
        if (updatedAtMs > latest) return false;
        if (appliedMs > latest) appliedMs = 0L; // stored by an older version from a fast PC clock
        return updatedAtMs > appliedMs && updatedAtMs > localMs && updatedAtMs >= todayMs;
    }

    /** True once the phone's own page sent a batch today: its habit alarms then outrank the PC's. */
    static boolean phoneOwnsHabits(Context context) {
        return prefs(context).getLong(KEY_LOCAL, 0L) >= startOfTodayMs();
    }

    static JSONArray mergePhonePrayers(Context context, JSONArray incoming, String cachedJson,
            long nowMs, int maxItems) throws JSONException {
        if (prefs(context).getLong(KEY_LOCAL, 0L) == 0L) return incoming;

        // A local batch without its device-owned slots is authoritative too.
        return merge(new JSONArray(cachedJson), incoming, phoneOwnsHabits(context), nowMs, maxItems);
    }

    static JSONArray merge(JSONArray cached, JSONArray incoming, boolean habits, long nowMs, int maxItems) {
        Map<String, JSONObject> selected = new LinkedHashMap<>();
        for (int pass = 0; pass < PASSES; pass++) {
            appendUpcoming(selected, cached, true, habits, pass, nowMs, maxItems);
            appendUpcoming(selected, incoming, false, habits, pass, nowMs, maxItems);
        }
        List<JSONObject> merged = new ArrayList<>(selected.values());
        merged.sort(Comparator.comparingLong(item -> item.optLong("triggerAtMs")));
        return new JSONArray(merged);
    }

    static final int PASSES = 3;
    static final int SKIP = -1;

    /**
     * Filling order under the alarm cap: the PC's doses, wake-ups and renewal reminder, then the phone's
     * own slots, then the rest of the PC batch. SKIP: the other side owns this slot.
     */
    static int mergePass(String id, String kind, boolean fromPhone, boolean habits) {
        boolean phoneOwnsSlot = "prayer".equals(kind)
                || (habits && ("habit".equals(kind) || id.startsWith("sunlight_")));
        if (fromPhone != phoneOwnsSlot) return SKIP;
        if (fromPhone) return 1;
        return "medication".equals(kind) || id.startsWith("wake_") || id.startsWith("suhoor_")
                || id.startsWith("renewal_") ? 0 : 2;
    }

    private static void appendUpcoming(Map<String, JSONObject> output, JSONArray alarms, boolean phone,
            boolean habits, int pass, long nowMs, int maxItems) {
        for (int i = 0; i < alarms.length() && output.size() < maxItems; i++) {
            JSONObject item = alarms.optJSONObject(i);
            if (item == null || item.optLong("triggerAtMs") <= nowMs) continue;
            String id = item.optString("id", "alarm_" + i);
            if (mergePass(id, item.optString("kind"), phone, habits) == pass) output.putIfAbsent(id, item);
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
