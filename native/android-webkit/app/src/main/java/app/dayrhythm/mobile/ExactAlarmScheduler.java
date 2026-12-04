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
import static app.dayrhythm.mobile.ReminderAlarmReceiver.PREFS_ALARMS;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.KEY_SCHEDULED_IDS;
import static app.dayrhythm.mobile.ReminderAlarmReceiver.KEY_CACHED_SCHEDULE;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

/** setAlarmClock scheduling: web batch, focus phase and reboot reschedule. */
final class ExactAlarmScheduler {
    private ExactAlarmScheduler() {
    }

    static int sanitizeSnoozeMinutes(int raw) {
        if (raw == 5 || raw == 10 || raw == 15) return raw;
        return 5;
    }

    public static void rescheduleFromPrefs(Context context) {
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
        scheduleBatchInternal(context, cached, true);
    }

    public static void scheduleBatchFromJson(Context context, String jsonArrayStr) {
        scheduleBatchInternal(context, jsonArrayStr, false);
    }

    private static void scheduleBatchInternal(Context context, String jsonArrayStr, boolean forceReschedule) {
        if (context == null || jsonArrayStr == null) return;
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;

        SharedPreferences prefs = context.getSharedPreferences(PREFS_ALARMS, Context.MODE_PRIVATE);
        String prevBatch = prefs.getString("last_batch_raw", "");
        if (!forceReschedule && jsonArrayStr.equals(prevBatch)) {
            return;
        }

        // Parse old signature map: reqCode -> signature (or seed legacy KEY_SCHEDULED_IDS once after upgrade)
        java.util.Map<Integer, String> prevMap = new java.util.HashMap<>();
        try {
            String prevMapJson = prefs.getString("scheduled_sigs_map", "{}");
            JSONObject prevObj = new JSONObject(prevMapJson != null ? prevMapJson : "{}");
            java.util.Iterator<String> keys = prevObj.keys();
            while (keys.hasNext()) {
                String k = keys.next();
                try {
                    prevMap.put(Integer.parseInt(k), prevObj.optString(k, ""));
                } catch (Exception ignored) {
                }
            }
            if (prevMap.isEmpty()) {
                String legacyCsv = prefs.getString(KEY_SCHEDULED_IDS, "");
                if (legacyCsv != null && !legacyCsv.isEmpty()) {
                    for (String token : legacyCsv.split(",")) {
                        try {
                            prevMap.put(Integer.parseInt(token.trim()), "");
                        } catch (Exception ignored) {
                        }
                    }
                }
            }
        } catch (Exception ignored) {
        }

        java.util.Map<Integer, String> nextMap = new java.util.HashMap<>();
        StringBuilder newIds = new StringBuilder();
        JSONObject nextMapObj = new JSONObject();
        long nowMs = System.currentTimeMillis();
        boolean anyAlarmChanged = false;

        String alarmsArrayStr = jsonArrayStr;
        String zoneId = "";
        try {
            String trimmed = jsonArrayStr.trim();
            JSONArray arr;
            if (trimmed.startsWith("{")) {
                JSONObject wrapper = new JSONObject(trimmed);
                SilencePolicy.save(context, wrapper);
                zoneId = wrapper.optString("timeZone", "");
                arr = wrapper.optJSONArray("alarms");
                if (arr == null) arr = new JSONArray();
                alarmsArrayStr = arr.toString();
            } else {
                arr = new JSONArray(trimmed);
                // A boot reschedule replays an old cache, which says nothing about the meeting now.
                if (!forceReschedule) SilencePolicy.reconcile(context, arr);
            }
            int maxItems = Math.min(arr.length(), 60);
            java.util.Map<String, Integer> codes = AlarmIds.allocate(context, arr, maxItems);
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
                nextMapObj.put(String.valueOf(reqCode), sig);
                if (newIds.length() > 0) newIds.append(",");
                newIds.append(reqCode);

                String oldSig = prevMap.get(reqCode);
                if (forceReschedule || !sig.equals(oldSig)) {
                    anyAlarmChanged = true;
                    scheduleSingleExactAlarm(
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
                    );
                }
            }
        } catch (Exception ignored) {
        }

        anyAlarmChanged |= StaleAlarmCleaner.cancelStale(context, am, prevMap.keySet(), nextMap.keySet(), nowMs, zoneId);

        SharedPreferences.Editor editor = prefs.edit()
                .putString("scheduled_sigs_map", nextMapObj.toString())
                .putString(KEY_SCHEDULED_IDS, newIds.toString())
                .putString(KEY_CACHED_SCHEDULE, alarmsArrayStr);
        if (!forceReschedule) {
            editor.putString("last_batch_raw", jsonArrayStr);
        }
        editor.apply();
        if (anyAlarmChanged || prevMap.isEmpty() || forceReschedule) {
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
