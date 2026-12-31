package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.time.DateTimeException;
import java.time.LocalDate;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.HashMap;
import java.util.Map;
import java.util.List;
import java.util.Set;

/**
 * Repeating medication rules from the page, kept in device-protected storage so doses can be renewed without
 * the WebView, also before the first unlock. Call under the exact scheduler lock.
 */
final class NativeMedRuleStore {
    /** Marks a dose planned here rather than by the page. */
    static final String RENEWED = "nativeRenewed";
    private static final String TAG = "NativeMedRules";
    private static final String PREFS = "dayrhythm_native_med_rules";
    private static final String RULES = "rules_json";
    private static final String COVERED = "covered_through";
    private static final String PHONE_ZONE = "phone_zone_at_sync";

    private NativeMedRuleStore() {}

    static SharedPreferences prefs(Context context) {
        Context device = Build.VERSION.SDK_INT < Build.VERSION_CODES.N || context.isDeviceProtectedStorage()
                ? context : context.createDeviceProtectedStorageContext();
        return device.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    record Safety(int minutes, long earliest) {
        long safeAt(long scheduled, long lastTaken) {
            long local = lastTaken > 0 && minutes > 0 ? lastTaken + minutes * 60_000L : 0;
            return Math.max(scheduled, Math.max(earliest, local));
        }
    }
    record Rules(List<MedRulePlan.Rule> meds, Set<LocalDate> fasting, ZoneId zone, LocalDate covered,
                 int snooze, Map<String, Safety> safety) {}

    // Credential storage: the actual tap times, and the full rules with names (see MedRuleVault).
    static SharedPreferences taps(Context context) {
        return context.getSharedPreferences(PREFS + "_taps", Context.MODE_PRIVATE);
    }

    static void taken(Context context, String medId, String occurrence, long at) {
        DirectBootAlarms.alreadyFired(context, "medication", occurrence, "");
        if (medId == null || medId.isEmpty()) return;
        SharedPreferences store = taps(context);
        String key = "taken:" + medId;
        if (at > store.getLong(key, 0)) store.edit().putLong(key, at).apply();
    }

    static void unmarkTaken(Context context, String occurrence) {
        prefs(context).edit().remove("fired:key:" + occurrence).commit();
    }
    // A late tap can change the safe time after the next alarm has already been registered.
    static long safeTime(Context context, String medId, long payload) {
        SharedPreferences store = prefs(context);
        try {
            String raw = store.getString(RULES, ""); // safety times are in the blanked copy too
            if (raw.isEmpty()) return payload;
            Safety safety = parse(raw).safety().get(medId);
            return safety == null ? payload : safety.safeAt(payload, taps(context).getLong("taken:" + medId, 0));
        } catch (JSONException | RuntimeException invalid) {
            return payload;
        }
    }

    /** Replaces the stored rules. An unreadable payload keeps the previous ones: old doses beat no doses. */
    static boolean save(Context context, String json) {
        try {
            Rules rules = parse(json);
            if (!taps(context).edit().putString(RULES, json).commit()) return false;
            return prefs(context).edit().putString(RULES, MedRuleVault.blank(json)).putString(COVERED, rules.covered().toString())
                    .putString(PHONE_ZONE, ZoneId.systemDefault().getId()).commit();
        } catch (JSONException | RuntimeException invalid) {
            Log.w(TAG, "Rejected medication rules: " + invalid.getClass().getSimpleName());
            return false;
        }
    }

    static void clear(Context context) {
        taps(context).edit().clear().apply();
        if (!prefs(context).edit().clear().commit()) throw new IllegalStateException("rules not cleared");
    }

    /** A PC batch replaces the page's doses, so its own dates are planned too and must not be filled in here. */
    static void coverPcBatch(Context context, JSONObject wrapper, JSONArray alarms) {
        try {
            LocalDate last = null;
            for (int i = 0; i < alarms.length(); i++) {
                JSONObject item = alarms.optJSONObject(i);
                if (item == null || !"medication".equals(item.opt("kind"))) continue;
                String id = item.optString("id");
                LocalDate date = id.matches("med_\\d{4}-\\d{2}-\\d{2}_.*") ? date(id.substring(4, 14)) : null;
                if (date != null && (last == null || date.isAfter(last))) last = date;
            }
            LocalDate day = wrapper == null ? null : date(wrapper.optString("habitDate"));
            LocalDate end = MedRulePlan.covered(day, last, alarms.length() >= ExactAlarmScheduler.MAX_BATCH_ITEMS - 1);
            LocalDate known = date(prefs(context).getString(COVERED, ""));
            if (end != null && known != null && end.isAfter(known)) {
                prefs(context).edit().putString(COVERED, end.toString()).apply();
            }
        } catch (RuntimeException failure) {
            Log.w(TAG, "Could not record the PC batch dates", failure);
        }
    }

    /** The cached alarms plus every dose they still lack, or null when nothing has to change. */
    static String extend(Context context, String cached, long nowMs) {
        try {
            SharedPreferences prefs = prefs(context);
            String stored = MedRuleVault.rules(context);
            if (stored.isEmpty()) return null;
            Rules rules = parse(stored);
            if (DirectBootAlarms.isUnlocked(context)) rules.safety().replaceAll((id, value) ->
                    new Safety(value.minutes(), value.safeAt(0, taps(context).getLong("taken:" + id, 0))));
            LocalDate covered = date(prefs.getString(COVERED, ""));
            ZoneId phone = ZoneId.systemDefault();
            String synced = prefs.getString(PHONE_ZONE, "");
            ZoneId zone = MedRulePlan.zone(rules.zone(), synced.isEmpty() ? phone : ZoneId.of(synced), phone);
            return extend(rules, covered == null ? rules.covered() : covered, zone, cached, nowMs);
        } catch (JSONException | RuntimeException failure) {
            Log.w(TAG, "Could not renew medication alarms", failure);
            return null;
        }
    }

    static String extend(Rules rules, LocalDate covered, ZoneId zone, String cached, long nowMs) throws JSONException {
        JSONArray alarms = alarms(cached);
        List<JSONObject> items = new ArrayList<>();
        List<MedRulePlan.Slot> slots = new ArrayList<>();
        Set<String> scheduled = new HashSet<>();
        for (int i = 0; i < alarms.length(); i++) {
            JSONObject item = alarms.optJSONObject(i);
            if (item == null) continue;
            items.add(item);
            if ("medication".equals(item.opt("kind"))) scheduled.add(item.optString("occurrenceKey"));
            slots.add(slot(item));
        }
        List<MedRulePlan.Planned> planned = MedRulePlan.plan(rules.meds(), rules.fasting(), covered, zone, nowMs);
        Set<String> ahead = new HashSet<>();
        for (MedRulePlan.Slot slot : slots) if (slot.at() > nowMs) ahead.add(slot.medId());
        for (MedRulePlan.Planned dose : planned) ahead.add(dose.medId());
        planned.addAll(MedRulePlan.afterGap(rules.meds(), rules.fasting(), covered, zone, nowMs, ahead));
        List<MedRulePlan.Planned> added = MedRulePlan.missing(slots, planned);
        int before = items.size();
        for (MedRulePlan.Planned dose : added) {
            if (!scheduled.add(dose.key())) continue;
            JSONObject item = item(dose, rules.snooze(), rules.safety().get(dose.medId()));
            items.add(item);
            slots.add(slot(item));
        }
        if (items.size() == before) return null;
        Set<Integer> kept = MedRulePlan.keep(slots, nowMs, ExactAlarmScheduler.MAX_BATCH_ITEMS);
        JSONArray out = new JSONArray();
        for (int i = 0; i < items.size(); i++) if (kept.contains(i)) out.put(items.get(i));
        return out.toString();
    }

    private static JSONArray alarms(String cached) throws JSONException {
        String raw = cached == null ? "" : cached.trim();
        if (raw.isEmpty()) return new JSONArray();
        if (!raw.startsWith("{")) return new JSONArray(raw);
        JSONArray inner = new JSONObject(raw).optJSONArray("alarms");
        return inner == null ? new JSONArray() : inner;
    }

    private static MedRulePlan.Slot slot(JSONObject item) {
        return new MedRulePlan.Slot(item.optString("id"), item.optString("medicationId"),
                "medication".equals(item.opt("kind")), item.optLong("triggerAtMs"));
    }

    /** Every medication marker the voice gate looks for is always set, so a renewed dose stays buttons only. */
    private static JSONObject item(MedRulePlan.Planned dose, int snooze, Safety safety) throws JSONException {
        JSONObject item = new JSONObject().put("id", dose.id()).put("occurrenceKey", dose.key())
                .put("kind", "medication").put("soundFamily", "medication").put("medicationId", dose.medId())
                .put("title", dose.title()).put("body", dose.body()).put("doseTime24", dose.doseTime24())
                .put("triggerAtMs", dose.at()).put("snoozeMinutes", snooze).put(RENEWED, true);
        if (safety.minutes() > 0) item.put("minimumDoseIntervalMinutes", safety.minutes());
        item.put(MedicationDose.SAFE, safety.safeAt(dose.at(), 0));
        return dose.muted() ? item.put("muted", true) : item;
    }

    static Rules parse(String json) throws JSONException {
        JSONObject root = new JSONObject(json);
        List<MedRulePlan.Rule> meds = new ArrayList<>();
        Map<String, Safety> safety = new HashMap<>();
        JSONArray list = root.getJSONArray("meds");
        for (int i = 0; i < list.length(); i++) {
            JSONObject med = list.getJSONObject(i);
            if (!MedicationDose.validId(med.opt("id"))) throw new JSONException("medication id");
            safety.put(med.getString("id"), new Safety(med.optInt("minimumDoseIntervalMinutes"),
                    med.optLong(MedicationDose.SAFE)));
            Set<Integer> days = new HashSet<>();
            JSONArray rawDays = med.getJSONArray("days");
            for (int d = 0; d < rawDays.length(); d++) days.add(rawDays.getInt(d));
            meds.add(new MedRulePlan.Rule(med.getString("id"), med.getString("name"), med.getString("title"),
                    med.getBoolean("active"), days, date(med.optString("start")), date(med.optString("end")),
                    date(med.optString("pausedUntil")), doses(med.getJSONArray("doses")), doses(med.getJSONArray("fastDoses"))));
        }
        Set<LocalDate> fasting = new HashSet<>();
        JSONArray dates = root.getJSONArray("fastingDates");
        for (int i = 0; i < dates.length(); i++) fasting.add(LocalDate.parse(dates.getString(i)));
        return new Rules(meds, fasting, ZoneId.of(root.getString("timeZone")),
                LocalDate.parse(root.getString("coveredThrough")), root.optInt("snoozeMinutes", 5), safety);
    }

    private static List<MedRulePlan.Dose> doses(JSONArray raw) throws JSONException {
        List<MedRulePlan.Dose> out = new ArrayList<>();
        for (int i = 0; i < raw.length(); i++) {
            JSONObject dose = raw.getJSONObject(i);
            out.add(new MedRulePlan.Dose(LocalTime.parse(dose.getString("time")), dose.getString("id"),
                    dose.getString("key"), dose.optString("body"), dose.optString("doseTime24"), dose.optBoolean("muted")));
        }
        return out;
    }

    private static LocalDate date(String iso) {
        try {
            return iso == null || iso.isEmpty() ? null : LocalDate.parse(iso);
        } catch (DateTimeException invalid) {
            return null;
        }
    }
}
