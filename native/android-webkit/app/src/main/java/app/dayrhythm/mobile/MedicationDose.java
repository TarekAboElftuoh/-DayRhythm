package app.dayrhythm.mobile;

import android.app.AlarmManager;
import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.HashMap;
import java.util.Iterator;
import java.util.Map;

/** Occurrence-scoped medication state. Call under the exact scheduler lock. */
final class MedicationDose {
    static final String SAFE = "earliestSafeDoseAtMs";
    private static final String TAKEN = "recent_taken_doses";
    private static final long RETAIN_MS = 48L * 60 * 60_000;

    private MedicationDose() {}

    static long epoch(Object raw) {
        if (!(raw instanceof Long || raw instanceof Integer)) return 0;
        long ms = ((Number) raw).longValue();
        return ms >= 946684800000L && ms < 253402300800000L ? ms : 0;
    }

    static boolean validId(Object raw) {
        if (!(raw instanceof String)) return false;
        String id = (String) raw;
        return id.length() <= 512 && !id.trim().isEmpty() && !"null".equals(id)
                && !id.matches("(?s).*[\\p{Cntrl}].*");
    }

    static boolean validDoseTime(Object raw) {
        return raw instanceof String && ("".equals(raw) || ((String) raw).matches("(?:[01]?\\d|2[0-3]):[0-5]\\d"));
    }

    static String key(JSONObject item) {
        if (item.has("medicationId") && !"".equals(item.opt("medicationId"))
                && !validId(item.opt("medicationId"))) return "";
        if (item.has("doseTime24") && !validDoseTime(item.opt("doseTime24"))) return "";
        if (!item.isNull("doseFollowUp") && item.optJSONObject("doseFollowUp") == null) return "";
        JSONObject follow = item.optJSONObject("doseFollowUp");
        if (follow != null) {
            long due = epoch(follow.opt("dueAtMs"));
            if (due == 0) return "";
            if (due == epoch(item.opt("triggerAtMs")) || !item.has("occurrenceKey")) {
                return validId(follow.opt("occurrenceKey")) ? follow.optString("occurrenceKey") : "";
            }
        }
        return validId(item.opt("occurrenceKey")) ? item.optString("occurrenceKey") : "";
    }

    static String actionKey(String fusion) {
        if (fusion == null) return "";
        try {
            JSONObject item = new JSONObject(fusion);
            return validId(item.opt("occurrenceKey")) ? item.optString("occurrenceKey") : "";
        } catch (JSONException invalid) {
            return "";
        }
    }

    static boolean requiresConfirmation(long tappedAtMs, long earliestSafeDoseAtMs) {
        return earliestSafeDoseAtMs > 0 && tappedAtMs < earliestSafeDoseAtMs;
    }

    static long safeTime(String fusion) {
        if (fusion == null) return 0;
        try {
            return epoch(new JSONObject(fusion).opt(SAFE));
        } catch (JSONException invalid) {
            return 0;
        }
    }

    private static SharedPreferences prefs(Context context) {
        return context.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE);
    }

    static JSONObject recent(Context context) {
        try {
            JSONObject taken = new JSONObject(prefs(context).getString(TAKEN, "{}"));
            long cutoff = System.currentTimeMillis() - RETAIN_MS;
            for (Iterator<String> it = taken.keys(); it.hasNext();) {
                if (epoch(taken.opt(it.next())) < cutoff) it.remove();
            }
            return taken;
        } catch (JSONException invalid) {
            return new JSONObject();
        }
    }

    static boolean taken(Context context, String kind, String key) {
        return "medication".equals(kind) && validId(key) && recent(context).has(key);
    }

    private static final String TIMES = "recent_dose_times";

    static void remember(Context context, SharedPreferences.Editor edit, String key, long tap, String dose) throws JSONException {
        JSONObject recent = recent(context);
        JSONObject times = times(context);
        for (Iterator<String> it = times.keys(); it.hasNext();) {
            if (!recent.has(it.next())) it.remove();
        }
        edit.putString(TIMES, times.put(key, dose == null ? "" : dose).toString());
        edit.putString(TAKEN, recent.put(key, tap).toString());
    }

    private static JSONObject times(Context context) {
        try { return new JSONObject(prefs(context).getString(TIMES, "{}")); }
        catch (JSONException ignored) { return new JSONObject(); }
    }

    // Web undo uses date:id:originalTime. The occurrence minute may have shifted while fasting.
    static boolean matchesUndo(String ref, String key, String original) {
        if (key.equals(ref)) return true;
        if (ref.endsWith(":day") && ref.length() > 15 && ref.charAt(10) == ':') {
            return key.equals("med_" + ref.substring(11, ref.length() - 4) + "_" + ref.substring(0, 10) + "_day");
        }
        int split = ref.length() - 6;
        if (split <= 11 || ref.charAt(10) != ':' || ref.charAt(split) != ':') return false;
        String time = ref.substring(split + 1);
        if (!validDoseTime(time) || (original != null && !original.isEmpty() && !original.equals(time))) return false;
        String prefix = "med_" + ref.substring(11, split);
        String day = "_" + ref.substring(0, 10) + "_";
        String collision = prefix + "_" + time.replace(":", "") + day;
        if (key.startsWith(collision)) return key.substring(collision.length()).matches("[0-9]+(__followup)?");
        if (!key.startsWith(prefix + day)) return false;
        String minute = key.substring((prefix + day).length()).replaceFirst("__followup$", "");
        if (original != null) return minute.matches("[0-9]+");
        return minute.equals(String.valueOf(Integer.parseInt(time.substring(0, 2)) * 60 + Integer.parseInt(time.substring(3))));
    }

    static void forgetFromPage(Context context, String ref) {
        if (!validId(ref)) return;
        synchronized (ExactAlarmScheduler.class) {
            JSONObject times = times(context);
            for (Iterator<String> it = recent(context).keys(); it.hasNext();) {
                String key = it.next();
                if (matchesUndo(ref, key, times.optString(key, null))) forget(context, key);
            }
            ExactAlarmScheduler.restore(context, false);
        }
        WidgetBoundaryScheduler.refreshAll(context);
    }

    /** An undone widget tap: the occurrence may alert again. */
    static void forget(Context context, String key) {
        NativeMedRuleStore.unmarkTaken(context, key); // before any re-arm, or the alarm is dropped
        JSONObject taken = recent(context);
        if (taken.remove(key) != null) prefs(context).edit().putString(TAKEN, taken.toString()).commit();
    }

    static void close(Context context, String key) {
        for (ActiveAlertStore.Entry entry : ActiveAlertStore.all(context)) {
            if ("medication".equals(entry.identity.kind) && key.equals(entry.identity.occurrenceKey)) {
                ActiveAlertCloser.closeAlert(context, entry.notifId);
            }
        }
        SnoozeStore.cancelDose(context, key);
        cancelBatchAlarm(context, key);
        // A dose taken early cancels its own alarm, which may have been the last one due to renew the rest.
        ExactAlarmScheduler.renewMedications(context);
    }

    /** Cancel only a still-owned batch code. The fire guard covers already queued broadcasts. */
    private static void cancelBatchAlarm(Context context, String key) {
        SharedPreferences prefs = prefs(context);
        String cached = prefs.getString(ReminderAlarmReceiver.KEY_CACHED_SCHEDULE, "[]");
        AlarmManager am = context.getSystemService(AlarmManager.class);
        if (am == null || cached == null) return;
        try {
            JSONArray items = new JSONArray(cached);
            Map<String, Long> matches = new HashMap<>();
            for (int i = 0; i < items.length(); i++) {
                JSONObject item = items.optJSONObject(i);
                if (item != null && "medication".equals(item.opt("kind")) && key.equals(key(item))
                        && validId(item.opt("id"))) {
                    matches.put(item.optString("id"), epoch(item.opt("triggerAtMs")));
                }
            }
            StaleAlarmCleaner.readSignatures(prefs, cached).forEach((code, signature) -> {
                String[] parts = signature.split("\\|", 4);
                if (parts.length >= 3 && "medication".equals(parts[2]) && AlarmIds.isBatchCode(code)
                        && parts[1].equals(String.valueOf(matches.get(parts[0])))) {
                    StaleAlarmCleaner.cancelPending(context, am, code);
                }
            });
        } catch (JSONException | RuntimeException ignored) {
            // The persisted completion still prevents re-delivery.
        }
    }
}
