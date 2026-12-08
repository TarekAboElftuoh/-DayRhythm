package app.dayrhythm.mobile;

import static app.dayrhythm.mobile.ReminderAlarmReceiver.ACTION_FIRE_ALARM;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_ALARM_ID;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_NOTIF_ID;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_KIND;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_TITLE;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_BODY;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_MED_ID;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_DOSE_TIME;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_SNOOZE_MIN;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_FUSION;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.EXTRA_TRIGGER_AT_MS;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.PREFS_ALARMS;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.KEY_SCHEDULED_IDS;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.KEY_CACHED_SCHEDULE;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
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
    private static final int MAX_BATCH_ITEMS = 60;

    private ExactAlarmScheduler() {
    }

    static int sanitizeSnoozeMinutes(int raw) {
        if (raw == 5 || raw == 10 || raw == 15) return raw;
        return 5;
    }

    public static synchronized void rescheduleFromPrefs(Context context) {
        if (context == null) return;
        SnoozeStore.restore(context);
        SharedPreferences prefs = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE);
        String cached = prefs.getString(KEY_CACHED_SCHEDULE, "");
        if (cached == null || cached.trim().isEmpty()) {
            cached = prefs.getString("last_batch_raw", "");
        }
        if (cached == null || cached.trim().isEmpty()) {
            return;
        }
        scheduleBatchInternal(context, cached, true, null);
    }

    public static void scheduleBatchFromJson(Context context, String jsonArrayStr) {
        scheduleBatchInternal(context, jsonArrayStr, false, null);
    }

    static void schedulePcBatchFromJson(Context context, String alarmsJson, long updatedAtMs, String habitScheduleJson) {
        try {
            if (!habitScheduleJson.isEmpty() && !PcScheduleGate.phoneOwnsHabits(context)) {
                alarmsJson = new JSONObject(habitScheduleJson).put("alarms", new JSONArray(alarmsJson)).toString();
            }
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
        String prevBatch = prefs.getString("last_batch_raw", "");
        if (pcUpdatedAtMs == null && !forceReschedule && jsonArrayStr.equals(prevBatch)) return;

        String prevCached = prefs.getString(KEY_CACHED_SCHEDULE, "[]");
        Map<Integer, String> prevMap = StaleAlarmCleaner.readSignatures(prefs, prevCached);
        Map<Integer, String> nextMap = new HashMap<>();
        long nowMs = System.currentTimeMillis();
        boolean anyAlarmChanged = false;

        String alarmsArrayStr;
        try {
            String trimmed = jsonArrayStr.trim();
            JSONObject wrapper = trimmed.startsWith("{") ? new JSONObject(trimmed) : null;
            JSONArray arr = wrapper == null ? new JSONArray(trimmed) : wrapper.optJSONArray("alarms");
            if (arr == null) return;
            JSONObject habitSlots = wrapper == null ? null : wrapper.optJSONObject("habitSlots");
            String habitDate = wrapper == null ? "" : wrapper.optString("habitDate");
            String zoneId = wrapper == null ? "" : wrapper.optString("timeZone");
            if (pcUpdatedAtMs != null) {
                if (!PcScheduleGate.accept(context, pcUpdatedAtMs)) return;
                JSONArray merged = PcScheduleGate.mergePhonePrayers(context, arr, prevCached, nowMs, MAX_BATCH_ITEMS);
                jsonArrayStr = wrapper == null ? merged.toString() : wrapper.put("alarms", merged).toString();
                if (jsonArrayStr.equals(prevBatch)) return;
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
            Predicate<String> staleHabits = StaleAlarmCleaner.staleHabits(arr, maxItems, habitSlots, habitDate);
            JSONArray allocation = forceReschedule ? arr
                    : StaleAlarmCleaner.reserveDueAlarms(arr, maxItems, prevMap, nextMap, nowMs, staleHabits);
            Map<String, Integer> codes = AlarmIds.allocate(context, allocation,
                    allocation == arr ? maxItems : allocation.length());
            List<Runnable> replacements = new ArrayList<>();
            for (int i = 0; i < maxItems; i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item == null) continue;
                long triggerAtMs = item.optLong("triggerAtMs", 0L);
                if (triggerAtMs <= nowMs + 1_000L) continue;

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

                String oldSig = prevMap.get(reqCode);
                if (forceReschedule || !sig.equals(oldSig)) {
                    anyAlarmChanged = true;
                    replacements.add(() -> scheduleSingleExactAlarm(
                            context,
                            reqCode,
                            alarmId,
                            kind,
                            title,
                            body,
                            medId,
                            doseTime,
                            triggerAtMs,
                            snoozeMin,
                            fusionJson
                    ));
                }
            }
            anyAlarmChanged |= StaleAlarmCleaner.cancelStale(context, am, prevMap, nextMap, nowMs, zoneId);
            StaleAlarmCleaner.closeStaleHabits(context, staleHabits);
            replacements.forEach(Runnable::run);
        } catch (JSONException ignored) {
            return;
        }

        Map<String, String> savedSignatures = new HashMap<>();
        nextMap.forEach((code, signature) -> savedSignatures.put(code.toString(), signature));
        SharedPreferences.Editor editor = prefs.edit()
                .putString("scheduled_sigs_map", new JSONObject(savedSignatures).toString())
                .putString(KEY_SCHEDULED_IDS, TextUtils.join(",", nextMap.keySet()))
                .putString(KEY_CACHED_SCHEDULE, alarmsArrayStr);
        if (!forceReschedule) {
            editor.putString("last_batch_raw", jsonArrayStr);
        }
        editor.apply();
        if (anyAlarmChanged || !alarmsArrayStr.equals(prevCached) || forceReschedule) {
            DayRhythmSyncService.onScheduleUpdated(context);
        }
    }

    private static final int FOCUS_ALARM_REQUEST_CODE = 49950;

    /** Native alarm for the running Focus (Pomodoro) phase end; replaced on each start, cancelled on pause/stop. */
    public static void scheduleFocusAlarm(Context context, long triggerAtMs, String title, String body, int snoozeMinutes) {
        if (context == null || triggerAtMs <= System.currentTimeMillis()) return;
        scheduleSingleExactAlarm(
                context,
                FOCUS_ALARM_REQUEST_CODE,
                "focus_pomodoro",
                "pomodoro",
                title,
                body,
                "",
                "",
                triggerAtMs,
                snoozeMinutes
        );
    }

    public static void cancelFocusAlarm(Context context) {
        if (context == null) return;
        SnoozeStore.cancel(context, FOCUS_ALARM_REQUEST_CODE);
        try {
            AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
            if (am == null) return;
            StaleAlarmCleaner.cancelPending(context, am, FOCUS_ALARM_REQUEST_CODE);
        } catch (Exception ignored) {
        }
    }

    public static void scheduleSingleExactAlarm(
            Context context,
            int requestCode,
            String alarmId,
            String kind,
            String title,
            String body,
            String medId,
            String doseTime,
            long triggerAtMs,
            int snoozeMinutes
    ) {
        scheduleSingleExactAlarm(context, requestCode, alarmId, kind, title, body, medId, doseTime, triggerAtMs, snoozeMinutes, "");
    }

    public static void scheduleSingleExactAlarm(
            Context context,
            int requestCode,
            String alarmId,
            String kind,
            String title,
            String body,
            String medId,
            String doseTime,
            long triggerAtMs,
            int snoozeMinutes,
            String fusionJson
    ) {
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        Intent fireIntent = new Intent(context, ReminderAlarmReceiver.class);
        fireIntent.setAction(ACTION_FIRE_ALARM);
        fireIntent.putExtra(EXTRA_NOTIF_ID, requestCode);
        fireIntent.putExtra(EXTRA_TRIGGER_AT_MS, triggerAtMs);
        fireIntent.putExtra(EXTRA_ALARM_ID, alarmId);
        fireIntent.putExtra(EXTRA_KIND, kind);
        fireIntent.putExtra(EXTRA_TITLE, title);
        fireIntent.putExtra(EXTRA_BODY, body);
        fireIntent.putExtra(EXTRA_MED_ID, medId);
        fireIntent.putExtra(EXTRA_DOSE_TIME, doseTime);
        fireIntent.putExtra(EXTRA_SNOOZE_MIN, sanitizeSnoozeMinutes(snoozeMinutes));
        fireIntent.putExtra(EXTRA_FUSION, fusionJson != null ? fusionJson : "");

        PendingIntent pi = PendingIntent.getBroadcast(
                context,
                requestCode,
                fireIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent showIntent = new Intent(context, MainActivity.class);
        showIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent showPi = PendingIntent.getActivity(
                context,
                requestCode + 300_000,
                showIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        boolean canExact = true;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            try {
                canExact = am.canScheduleExactAlarms();
            } catch (Throwable ignored) {
                canExact = false;
            }
        }
        if (canExact) {
            try {
                // setAlarmClock() bypasses OnePlus OxygenOS Doze & background throttling reliably!
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(triggerAtMs, showPi), pi);
                return;
            } catch (SecurityException ignored) {
                // Exact alarm permission revoked (e.g. OxygenOS / Android 12-16); fall back safely.
            } catch (Throwable ignored) {
                // Fall back safely.
            }
        }
        try {
            am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAtMs, pi);
        } catch (SecurityException ignored) {
        } catch (Throwable ignored) {
        }
    }
}
