package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Collection;
import java.util.Date;
import java.util.HashMap;
import java.util.HashSet;
import java.util.Iterator;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;
import java.util.TreeSet;

/** AlarmManager request codes (also notification ids): stable per alarm id and never shared by two ids. */
final class AlarmIds {
    private static final String KEY_CODES = "alarm_id_codes";
    private static final int BASE = 5000;
    private static final int SPAN = 40000;

    private AlarmIds() {
    }

    /** The id's own hash slot; only a collision moves an alarm away from it. */
    static int baseCode(String alarmId) {
        return BASE + Math.abs(alarmId.hashCode() % SPAN);
    }

    static boolean isBatchCode(int code) {
        return code >= BASE && code < BASE + SPAN && !reserved(code);
    }

    /** 7100-8099 belongs to the live-alert notification ids. */
    private static boolean reserved(int code) {
        return code >= 7100 && code < 8100;
    }

    /** Probe past other active occurrences even when two Java hashes collide. Called under the scheduler lock. */
    static int liveCode(Context context, String ref, String kind, String medId, String doseTime) {
        String key = ref == null || ref.isEmpty() ? kind + "|" + medId + "|" + doseTime : ref;
        int slot = Math.floorMod(key.hashCode(), 1000);
        Set<Integer> used = new HashSet<>();
        for (ActiveAlertStore.Entry alert : ActiveAlertStore.all(context)) {
            if (!reserved(alert.notifId)) continue;
            if (key.equals(alert.identity.ref())) return alert.notifId;
            used.add(alert.notifId);
        }
        for (int offset = 0; offset < 1000; offset++) {
            int code = 7100 + (slot + offset) % 1000;
            if (!used.contains(code)) return code;
        }
        throw new IllegalStateException("No free live alarm slot");
    }

    /** An id keeps its previous code; a new one takes its hash slot or the next free one. */
    static Map<String, Integer> assign(Collection<String> ids, Map<String, Integer> previous) {
        Map<String, Integer> out = new HashMap<>();
        Set<Integer> used = new HashSet<>();
        TreeSet<String> sorted = new TreeSet<>(ids);
        for (String id : sorted) {
            Integer kept = previous.get(id);
            if (kept != null && used.add(kept)) out.put(id, kept);
        }
        for (String id : sorted) {
            if (out.containsKey(id)) continue;
            int code = baseCode(id);
            while (reserved(code) || !used.add(code)) code = BASE + (code - BASE + 1) % SPAN;
            out.put(id, code);
        }
        return out;
    }

    /** Codes for one batch, keyed by alarm id, remembered for the next refresh. */
    static synchronized Map<String, Integer> allocate(Context context, JSONArray alarms, int maxItems) {
        SharedPreferences prefs = context.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE);
        Map<String, Integer> previous = new HashMap<>();
        try {
            JSONObject saved = new JSONObject(prefs.getString(KEY_CODES, "{}"));
            for (Iterator<String> it = saved.keys(); it.hasNext(); ) {
                String id = it.next();
                previous.put(id, saved.optInt(id));
            }
        } catch (Exception ignored) {
        }
        List<String> ids = new ArrayList<>();
        for (int i = 0; i < maxItems; i++) {
            JSONObject item = alarms.optJSONObject(i);
            if (item != null) ids.add(item.optString("id", "alarm_" + i));
        }
        Map<String, Integer> codes = assign(ids, previous);
        prefs.edit().putString(KEY_CODES, new JSONObject(codes).toString()).apply();
        return codes;
    }

    /** Today's water alarm ids in the user's zone (device zone when unknown). */
    static List<String> waterIds(long nowMs, String zoneId) {
        SimpleDateFormat sdf = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        sdf.setTimeZone(zoneId == null || zoneId.isEmpty() ? TimeZone.getDefault() : TimeZone.getTimeZone(zoneId));
        String todayIso = sdf.format(new Date(nowMs));
        List<String> ids = new ArrayList<>();
        for (int cup = 1; cup <= 20; cup++) ids.add("water_" + todayIso + "_" + cup);
        return ids;
    }
}
