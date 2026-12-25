package app.dayrhythm.mobile;

import android.content.Context;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.Map;

/** Adds doses the locked snapshot has run out of, e.g. after the phone was off for longer than a week. */
final class LockedDoseRenewal {
    private LockedDoseRenewal() {}

    /** The snapshot itself when nothing is missing or the rules cannot be read. */
    static JSONArray extend(Context device, JSONArray slots, long nowMs) {
        try {
            JSONArray known = new JSONArray();
            Map<String, Integer> codes = new HashMap<>();
            for (int i = 0; i < slots.length(); i++) {
                JSONObject slot = slots.getJSONObject(i);
                codes.put(slot.getString("id"), slot.getInt("code"));
                known.put(new JSONObject().put("id", slot.getString("id")).put("kind", slot.optString("kind"))
                        .put("triggerAtMs", slot.optLong("at")));
            }
            String extended = NativeMedRuleStore.extend(device, known.toString(), nowMs);
            if (extended == null) return slots;
            JSONArray all = new JSONArray(extended);
            Map<String, JSONObject> added = new HashMap<>();
            for (int i = 0; i < all.length(); i++) {
                JSONObject item = all.getJSONObject(i);
                if (!codes.containsKey(item.getString("id"))) added.put(item.getString("id"), item);
            }
            java.util.Set<String> ids = new java.util.HashSet<>(codes.keySet());
            ids.addAll(added.keySet());
            Map<String, Integer> assigned = AlarmIds.assign(ids, codes);
            JSONArray out = new JSONArray(slots.toString());
            for (Map.Entry<String, JSONObject> dose : added.entrySet()) {
                out.put(DirectBootAlarms.entry(dose.getValue(), assigned.get(dose.getKey()), dose.getKey(),
                        "medication", dose.getValue().getLong("triggerAtMs")));
            }
            return out;
        } catch (JSONException | RuntimeException failure) {
            Log.w("DayRhythmDirectBoot", "Could not renew locked doses", failure);
            return slots;
        }
    }
}
