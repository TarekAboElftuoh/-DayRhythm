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

    private static final Pattern REMINDER = Pattern.compile("^(med|medication|sleep|wake|suhoor|prayer|adhan)_(.+)$");
    private static final Pattern DATE = Pattern.compile("\\d{4}-\\d{2}-\\d{2}");

    private StaleItemSlots() {}

    // Preserve the date, medication/dose or prayer name. Only the trailing delivery time changes.
    private static String reminderSlot(String id) {
        return id.replaceFirst("_(?:-?\\d+|\\d{1,2}:\\d{2})$", "");
    }

    private static boolean staleReminder(String id, Set<String> active, Set<String> replacements,
                                         String date, JSONObject itemSlots) {
        if (active.contains(id)) return false;
        String slot = reminderSlot(id);
        if (replacements.contains(slot)) return true;
        Matcher day = DATE.matcher(id);
        if (!day.find() || !DATE.matcher(date).matches()) return false;
        if (!date.equals(day.group())) return day.group().compareTo(date) < 0;
        if (itemSlots == null) return false;
        String key = slot.replace("_" + date, "");
        // Older batches only describe task slots. Absence there says nothing about reminders.
        if (itemSlots.has(key)) return !id.equals(itemSlots.optString(key));
        return itemSlots.has(slot) && !id.equals(itemSlots.optString(slot));
    }

    static String wrapPcBatch(Context context, String alarmsJson, String slotsJson) throws JSONException {
        if (slotsJson == null || slotsJson.isEmpty()) return alarmsJson;
        JSONObject wrapper = new JSONObject(slotsJson);
        if (PcScheduleGate.phoneOwnsHabits(context)) wrapper.remove("habitSlots");
        return wrapper.put("alarms", new JSONArray(alarmsJson)).toString();
    }

    static Predicate<String> stale(JSONArray alarms, int maxItems, JSONObject wrapper, JSONObject taken) {
        Map<String, String> upcoming = new HashMap<>();
        Set<String> completed = new HashSet<>();
        Set<String> activeWater = new HashSet<>();
        Set<String> active = new HashSet<>();
        Set<String> replacements = new HashSet<>();
        for (int i = 0; i < maxItems; i++) {
            JSONObject alarm = alarms.optJSONObject(i);
            if (alarm == null) continue;
            String id = alarm.optString("id");
            if ("medication".equals(alarm.opt("kind")) && taken.has(MedicationDose.key(alarm))) {
                completed.add(id);
                continue;
            }
            if (id.startsWith("water_")) activeWater.add(id);
            if (REMINDER.matcher(id).matches()) {
                active.add(id);
                replacements.add(reminderSlot(id));
            }
            Matcher match = SLOT.matcher(id);
            if (match.matches()) upcoming.put(datedKey(match), id);
        }
        String date = wrapper == null ? "" : wrapper.optString("habitDate");
        JSONObject habitSlots = wrapper == null ? null : wrapper.optJSONObject("habitSlots");
        JSONObject itemSlots = wrapper == null ? null : wrapper.optJSONObject("itemSlots");
        return id -> {
            if (id == null) return false;
            if (completed.contains(id)) return true;
            if (REMINDER.matcher(id).matches()) return staleReminder(id, active, replacements, date, itemSlots);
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
