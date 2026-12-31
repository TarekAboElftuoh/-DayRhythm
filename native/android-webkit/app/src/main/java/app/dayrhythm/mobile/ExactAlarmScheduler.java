package app.dayrhythm.mobile;

import static app.dayrhythm.mobile.ReminderAlarmReceiver.PREFS_ALARMS;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.KEY_SCHEDULED_IDS;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.KEY_CACHED_SCHEDULE;

import android.app.AlarmManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.text.TextUtils;

import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Predicate;

/** setAlarmClock scheduling: web batch, focus phase and reboot reschedule. */
final class ExactAlarmScheduler {
    static final int MAX_BATCH_ITEMS = 120;

    private ExactAlarmScheduler() {
    }

    static int sanitizeSnoozeMinutes(int raw) {
        if (raw == 5 || raw == 10 || raw == 15) return raw;
        return 5;
    }

    private static volatile boolean restoredThisProcess;

    // A force-stop clears AlarmManager but leaves the native schedule and signatures intact.
    static void restoreOnOpen(Context context) {
        if (context == null || restoredThisProcess) return;
        Context app = context.getApplicationContext();
        new Thread(() -> {
            try {
                restoreOnOpenIfNeeded(app);
            } catch (RuntimeException failure) {
                android.util.Log.w("ExactAlarmScheduler", "Alarm restore failed", failure);
            }
        }, "DayRhythmAlarmRestore").start();
    }

    private static synchronized void restoreOnOpenIfNeeded(Context app) {
        if (!restoredThisProcess) restoreAfterGap(app, false, StaleAlarmCleaner.DELIVERY_GRACE_MS);
    }

    /** Boot, app replaced, clock change or reopen: tell about doses nothing rang, then re-arm. */
    static synchronized void restoreAfterGap(Context context, boolean zoneChanged, long graceMs) {
        if (!zoneChanged && context != null) MissedDoses.report(context, graceMs); // a zone change moves no instant
        restore(context, zoneChanged);
    }

    static synchronized void restore(Context context, boolean zoneChanged) {
        if (context == null) return;
        FocusAlarm.restore(context);
        SnoozeStore.restore(context);
        SharedPreferences prefs = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE);
        String cached = prefs.getString(KEY_CACHED_SCHEDULE, "");
        if (cached == null || cached.trim().isEmpty()) cached = prefs.getString("last_batch_raw", "");
        String restored = ScheduleZone.restore(prefs, cached, zoneChanged);
        String renewed = NativeMedRuleStore.extend(context, restored, System.currentTimeMillis());
        if (renewed != null) restored = renewed;
        if (restored != null && !restored.isEmpty()) scheduleBatchInternal(context, restored, true, null);
        restoredThisProcess = true;
    }

    /** Tops the cached schedule up to a week of doses from the stored rules. Usually a no-op after the first call of a day. */
    static synchronized void renewMedications(Context context) {
        try {
            String cached = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE).getString(KEY_CACHED_SCHEDULE, "");
            String renewed = NativeMedRuleStore.extend(context, cached, System.currentTimeMillis());
            if (renewed != null) scheduleBatchInternal(context, renewed, true, null);
        } catch (RuntimeException failure) {
            android.util.Log.w("ExactAlarmScheduler", "Medication renewal failed", failure);
        }
    }

    public static void scheduleBatchFromJson(Context context, String jsonArrayStr) {
        scheduleBatchInternal(context, jsonArrayStr, false, null);
    }

    static void schedulePcBatchFromJson(Context context, String alarmsJson, long updatedAtMs, String habitScheduleJson) {
        try {
            alarmsJson = StaleItemSlots.wrapPcBatch(context, alarmsJson, habitScheduleJson);
        } catch (JSONException ignored) {
        }
        scheduleBatchInternal(context, alarmsJson, false, updatedAtMs);
    }

    private static synchronized void scheduleBatchInternal(Context context, String jsonArrayStr,
            boolean forceReschedule, Long pcUpdatedAtMs) {
        if (context == null || jsonArrayStr == null) return;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        SharedPreferences prefs = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE);
        boolean rearm = AlarmRegistration.needsRearm(prefs.getBoolean(AlarmRegistration.INEXACT, false),
                AlarmRegistration.canExact(am));
        String prevBatch = prefs.getString("last_batch_raw", "");
        String prevCached = prefs.getString(KEY_CACHED_SCHEDULE, "[]");
        Map<Integer, String> prevMap = StaleAlarmCleaner.readSignatures(prefs, prevCached);
        Map<Integer, String> nextMap = new HashMap<>();
        long nowMs = System.currentTimeMillis();
        boolean anyAlarmChanged = false;

        String alarmsArrayStr;
        JSONArray bootSchedule = new JSONArray();
        try {
            String trimmed = jsonArrayStr.trim();
            JSONObject wrapper = trimmed.startsWith("{") ? new JSONObject(trimmed) : null;
            if (wrapper != null && pcUpdatedAtMs == null && !forceReschedule && wrapper.has("voiceMedicationNames")) {
                VoiceAlertGate.saveMedicationNames(context, wrapper.remove("voiceMedicationNames"));
                jsonArrayStr = wrapper.toString();
            }
            if (pcUpdatedAtMs == null && !forceReschedule && !rearm && jsonArrayStr.equals(prevBatch)
                    && DirectBootAlarms.hasSchedule(context)) return;
            JSONArray arr = wrapper == null ? new JSONArray(trimmed) : wrapper.optJSONArray("alarms");
            if (arr == null) {
                if (wrapper != null && pcUpdatedAtMs == null) {
                    SilencePolicy.save(context, wrapper);
                    DirectBootAlarms.save(context, prefs, null);
                }
                return;
            }
            String zoneId = wrapper == null ? "" : wrapper.optString("timeZone");
            if (pcUpdatedAtMs != null) {
                if (!PcScheduleGate.accept(context, pcUpdatedAtMs)) return;
                JSONArray merged = PcScheduleGate.mergePhonePrayers(context, arr, prevCached, nowMs, MAX_BATCH_ITEMS);
                jsonArrayStr = wrapper == null ? merged.toString() : wrapper.put("alarms", merged).toString();
                if (!rearm && jsonArrayStr.equals(prevBatch)) return;
                NativeMedRuleStore.coverPcBatch(context, wrapper, merged);
                SilencePolicy.reconcile(context, arr);
                arr = merged;
            } else if (wrapper != null) {
                SilencePolicy.save(context, wrapper);
            } else if (!forceReschedule) {
                // A boot reschedule replays an old cache, which says nothing about the meeting now.
                SilencePolicy.reconcile(context, arr);
            }
            alarmsArrayStr = arr.toString();
            int maxItems = Math.min(arr.length(), MAX_BATCH_ITEMS);
            JSONObject taken = MedicationDose.recent(context);
            Predicate<String> staleSlots = StaleItemSlots.stale(arr, maxItems, wrapper, taken);
            // A cold open may coincide with an in-flight alarm. Preserve its delivery grace.
            JSONArray allocation = StaleAlarmCleaner.reserveDueAlarms(arr, maxItems, prevMap, nextMap, nowMs, staleSlots);
            Map<String, Integer> codes = AlarmIds.allocate(context, allocation,
                    allocation == arr ? maxItems : allocation.length());
            List<Runnable> replacements = new ArrayList<>();
            for (int i = 0; i < maxItems; i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item == null) continue;
                if ("medication".equals(item.opt("kind")) && (taken.has(MedicationDose.key(item))
                        || MedicationDose.epoch(item.opt("triggerAtMs")) == 0)) continue;
                long triggerAtMs = item.optLong("triggerAtMs", 0L);
                if (triggerAtMs <= nowMs || (!forceReschedule && !rearm && triggerAtMs <= nowMs + 1_000L)) continue;

                String alarmId = item.optString("id", "alarm_" + i);
                String kind = item.optString("kind", "general");
                String title = item.optString("title", "تنبيه إيقاع اليوم");
                String body = item.optString("body", "");
                String medId = item.optString("medicationId", "");
                String doseTime = item.optString("doseTime24", "");
                int snoozeMin = sanitizeSnoozeMinutes(item.optInt("snoozeMinutes", 5));
                String fusionJson = QuickActionProcessor.fusionJsonFrom(item);
                int reqCode = codes.get(alarmId);
                String sig = alarmId + "|" + triggerAtMs + "|" + kind + "|" + title + "|" + body + "|" + medId + "|" + doseTime + "|" + snoozeMin + "|" + fusionJson;
                nextMap.put(reqCode, sig);
                bootSchedule.put(DirectBootAlarms.entry(item, reqCode, alarmId, kind, triggerAtMs));

                String oldSig = prevMap.get(reqCode);
                if (forceReschedule || rearm || !sig.equals(oldSig)) {
                    anyAlarmChanged = true;
                    replacements.add(() -> scheduleSingleExactAlarm(context, reqCode, alarmId, kind,
                            title, body, medId, doseTime, triggerAtMs, snoozeMin, fusionJson));
                }
            }
            anyAlarmChanged |= StaleAlarmCleaner.cancelStale(context, am, prevMap, nextMap, nowMs, zoneId);
            StaleAlarmCleaner.closeStaleSlots(context, staleSlots);
            if (rearm || forceReschedule) prefs.edit().remove(AlarmRegistration.INEXACT).apply();
            replacements.forEach(Runnable::run);
        } catch (JSONException unreadable) { // the message can quote alarm text
            android.util.Log.w("ExactAlarmScheduler", "Dropped an unreadable alarm batch"); return;
        }

        Map<String, String> savedSignatures = new HashMap<>();
        nextMap.forEach((code, signature) -> savedSignatures.put(code.toString(), signature));
        SharedPreferences.Editor editor = prefs.edit()
                .putString("scheduled_sigs_map", new JSONObject(savedSignatures).toString())
                .putString(KEY_SCHEDULED_IDS, TextUtils.join(",", nextMap.keySet()))
                .putString(KEY_CACHED_SCHEDULE, alarmsArrayStr);
        editor.putString(ScheduleZone.ZONE, java.time.ZoneId.systemDefault().getId());
        if (!forceReschedule) {
            if (pcUpdatedAtMs == null) editor.remove(ScheduleZone.RECALCULATE);
            editor.putString("last_batch_raw", jsonArrayStr);
        }
        editor.apply();
        DirectBootAlarms.save(context, prefs, bootSchedule);
        if (anyAlarmChanged || !alarmsArrayStr.equals(prevCached) || forceReschedule) {
            DayRhythmSyncService.onScheduleUpdated(context);
        }
    }

    static synchronized void updateFocusSession(Context context, Object raw) throws JSONException {
        FocusAlarm.accept(context, raw);
    }

    static synchronized void onFocusAction(Context context, Intent intent, long tap) {
        QuickActionProcessor.onFocus(context, intent, tap);
    }

    public static synchronized void scheduleFocusAlarm(Context context, long at, String title, String body, int minutes) {
        FocusAlarm.schedule(context, at, title, body, minutes);
    }

    public static synchronized void cancelFocusAlarm(Context context) {
        FocusAlarm.cancel(context);
    }

    public static void scheduleSingleExactAlarm(
            Context context, int requestCode, String alarmId, String kind, String title, String body,
            String medId, String doseTime, long triggerAtMs, int snoozeMinutes
    ) {
        scheduleSingleExactAlarm(context, requestCode, alarmId, kind, title, body, medId, doseTime, triggerAtMs, snoozeMinutes, "");
    }

    public static void scheduleSingleExactAlarm(
            Context context, int requestCode, String alarmId, String kind, String title, String body,
            String medId, String doseTime, long triggerAtMs, int snoozeMinutes, String fusionJson
    ) {
        AlarmRegistration.register(context, requestCode, alarmId, kind, title, body, medId, doseTime,
                triggerAtMs, snoozeMinutes, fusionJson);
    }
}
