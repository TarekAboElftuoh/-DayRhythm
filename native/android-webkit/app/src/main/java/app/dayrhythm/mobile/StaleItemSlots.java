package app.dayrhythm.mobile;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.function.Predicate;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Stable schedule keys survive delivery and let replacements invalidate old occurrences. */
final class StaleItemSlots {
    private static final Pattern SLOT = Pattern.compile("^(habit|event|daytask)_(\\d{4}-\\d{2}-\\d{2})_(.+)_-?\\d+$");

    private StaleItemSlots() {}

    static String wrapPcBatch(Context context, String alarmsJson, String slotsJson) throws JSONException {
        if (slotsJson == null || slotsJson.isEmpty()) return alarmsJson;
        JSONObject wrapper = new JSONObject(slotsJson);
        if (PcScheduleGate.phoneOwnsHabits(context)) wrapper.remove("habitSlots");
        return wrapper.put("alarms", new JSONArray(alarmsJson)).toString();
    }

    static Predicate<String> stale(JSONArray alarms, int maxItems, JSONObject wrapper) {
        Map<String, String> upcoming = new HashMap<>();
        Set<String> activeWater = new HashSet<>();
        for (int i = 0; i < maxItems; i++) {
            JSONObject alarm = alarms.optJSONObject(i);
            if (alarm == null) continue;
            String id = alarm.optString("id");
            if (id.startsWith("water_")) activeWater.add(id);
            Matcher match = SLOT.matcher(id);
            if (match.matches()) upcoming.put(datedKey(match), id);
        }
        String date = wrapper == null ? "" : wrapper.optString("habitDate");
        JSONObject habitSlots = wrapper == null ? null : wrapper.optJSONObject("habitSlots");
        JSONObject itemSlots = wrapper == null ? null : wrapper.optJSONObject("itemSlots");
        return id -> {
            if (id == null) return false;
            if (id.startsWith("water_")) return !activeWater.contains(id);
            Matcher match = SLOT.matcher(id);
            if (!match.matches()) return false;
            String kind = match.group(1);
            String key = datedKey(match);
            String replacement = upcoming.get(key);
            if (replacement != null) return !replacement.equals(id);
            if (!date.equals(match.group(2))) return false;
            if ("habit".equals(kind)) return habitSlots != null && !id.equals(habitSlots.optString(key));
            return itemSlots != null && !id.equals(itemSlots.optString(kind + "_" + match.group(3)));
        };
    }

    private static String datedKey(Matcher match) {
        return match.group(1) + "_" + match.group(2) + "_" + match.group(3);
    }
}
