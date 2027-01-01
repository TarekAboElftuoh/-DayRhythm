package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

/** Every path that makes an alert ring: scheduled, live and relayed. */
final class AlarmFirePipeline {
    private AlarmFirePipeline() {}

    private static void logFailure(String step, Exception error) {
        android.util.Log.e("DayRhythmAlarm", step + " failed: " + error.getClass().getSimpleName());
    }

    private static final java.util.Map<String, Long> RECENT_FIRED_KEYS = new java.util.concurrent.ConcurrentHashMap<>();

    // Shorter than the smallest snooze re-fire (5 min), long enough for the scheduled, live and relayed paths.
    private static final long KEY_DEDUPE_MS = 240_000L;
    private static final long TITLE_DEDUPE_MS = 90_000L;
    private static final long SUN_DEDUPE_MS = 26L * 60L * 60_000L;

    static boolean isSunlightAlert(String key, String kind, String family) {
        return (key != null && key.startsWith("sunlight_"))
                || (String.valueOf(kind).matches("event|general|meeting_event")
                    && String.valueOf(family).matches("sunrise|noon_sun|sunset|sunlight_end"));
    }

    private static boolean firedWithin(String entry, long windowMs, long now) {
        Long prev = RECENT_FIRED_KEYS.get(entry);
        return prev != null && now - prev < windowMs;
    }

    private static String habitSlotKey(String key) {
        if (key == null || !key.startsWith("habit_")) return "";
        int last = key.lastIndexOf('_');
        return last > 6 ? "habit:" + key.substring(0, last) : "";
    }

    /** One ring per occurrence across every fire path; habits also dedupe by habit+date within KEY_DEDUPE_MS. */
    static synchronized boolean isDuplicateFire(String occurrenceKey, String title) {
        long now = System.currentTimeMillis();
        String t = title != null ? title.replaceAll("\\s+", " ").trim() : "";
        boolean keyed = occurrenceKey != null && !occurrenceKey.isEmpty();
        if (keyed) {
            long window = occurrenceKey.startsWith("sunlight_") ? SUN_DEDUPE_MS : KEY_DEDUPE_MS;
            String habitKey = habitSlotKey(occurrenceKey);
            if (firedWithin("occ:" + occurrenceKey, window, now)
                    || (!habitKey.isEmpty() && firedWithin(habitKey, KEY_DEDUPE_MS, now))
                    || firedWithin("unkeyed:" + t, TITLE_DEDUPE_MS, now)) return true;
            RECENT_FIRED_KEYS.put("occ:" + occurrenceKey, now);
            if (!habitKey.isEmpty()) RECENT_FIRED_KEYS.put(habitKey, now);
        } else {
            if (t.isEmpty()) return false;
            if (firedWithin("title:" + t, TITLE_DEDUPE_MS, now)) return true;
            RECENT_FIRED_KEYS.put("unkeyed:" + t, now);
        }
        RECENT_FIRED_KEYS.put("title:" + t, now);
        if (RECENT_FIRED_KEYS.size() > 80) {
            RECENT_FIRED_KEYS.entrySet().removeIf(e -> now - e.getValue()
                    > (e.getKey().startsWith("occ:sunlight_") ? SUN_DEDUPE_MS : KEY_DEDUPE_MS));
        }
        return false;
    }

    /** A page dismissal lets unkeyed alarms ring again; keyed entries stay. */
    static void forgetUnkeyedFires() {
        RECENT_FIRED_KEYS.keySet().removeIf(k -> !k.startsWith("occ:"));
    }

    static void scheduleUnattendedAutoSnooze(Context context, int notifId, String alarmId, String kind,
            String title, String body, String medId, String doseTime, String fusionJson) {
        if (context == null) return;
        SnoozeStore.arm(context, notifId, alarmId, kind, title, body, medId, doseTime, fusionJson);
    }

    static void unattended(Context app, int notifId, String alarmId, String kind,
            String title, String body, String medId, String doseTime, String fusionJson) {
        AlertIdentity identity = new AlertIdentity(QuickActionProcessor.fusionOccurrenceKey(fusionJson), alarmId, kind, medId);
        ActiveAlertCloser.closeAlert(app, notifId);
        // The web card has no timer of its own on Android: release it (and its queue) by key.
        QuickActionProcessor.notifyWebDismissed("", identity.signalAlertId(), "auto_snooze");
        if ("charge".equals(kind) || "water".equals(kind) || SilencePolicy.isBedtime(alarmId, identity.occurrenceKey)) return; // close only
        if (isSunlightAlert(identity.occurrenceKey, kind, QuickActionProcessor.soundFamilyFrom(fusionJson))) return;
        long retryAtMs = System.currentTimeMillis() + 5L * 60_000L;
        SnoozeStore.schedule(app, notifId, alarmId != null ? alarmId : ("autosnooze_" + notifId),
                kind != null ? kind : "general", title != null ? title : "تذكير · إيقاع اليوم",
                body != null ? body : "إعادة تنبيه تلقائية بعد 5 دقائق", medId != null ? medId : "",
                doseTime != null ? doseTime : "", retryAtMs, 5, fusionJson);
    }

    public static void triggerImmediateNativeAlarm(
            Context context, String title, String body, String kind, boolean continuous, int snoozeMinutes) {
        triggerImmediateNativeAlarm(context, title, body, kind, continuous, snoozeMinutes, null, "", "", "");
    }

    /** Full-payload immediate path: alarmId / medId / doseTime / fusion blob (habit + occurrenceKey) reach "تم" intact. */
    public static void triggerImmediateNativeAlarm(Context context, String title, String body, String kind,
            boolean continuous, int snoozeMinutes, String alarmIdIn, String medIdIn, String doseTimeIn, String fusionJsonIn) {
        fireImmediate(context, title, body, kind, continuous, snoozeMinutes, alarmIdIn, medIdIn, doseTimeIn, fusionJsonIn, false);
    }

    private static void fireImmediate(Context context, String title, String body, String kind, boolean continuous,
            int snoozeMinutes, String alarmIdIn, String medIdIn, String doseTimeIn, String fusionJsonIn, boolean testRing) {
        if (context == null) return;
        synchronized (ExactAlarmScheduler.class) {
            final String medId = medIdIn != null ? medIdIn : "";
            final String doseTime = doseTimeIn != null ? doseTimeIn : "";
            final String fusionJson = fusionJsonIn != null ? fusionJsonIn : "";
            String key = QuickActionProcessor.fusionOccurrenceKey(fusionJson);
            if (MedicationDose.taken(context, kind, key)) return;
            boolean testing = testRing || TestRing.claim(key, title);
            String ref = !key.isEmpty() ? key : alarmIdIn;
            if (!testing && isDuplicateFire(ref, title)) return;
            if (!testing && DirectBootAlarms.alreadyFired(context, kind, key, alarmIdIn)) return;
            try {
                int notifId = AlarmIds.liveCode(context, ref, kind, medId, doseTime);
                String alarmId = alarmIdIn != null && !alarmIdIn.isEmpty() ? alarmIdIn
                        : key.isEmpty() ? "live_" + notifId : key;
                boolean silent = !testing && SilencePolicy.silences(context, kind, alarmId, fusionJson);
                boolean fullScreen = !silent && AlarmScreen.shouldShowFullScreenAlert(context);
                AlarmDelivery.deliver(silent, () -> AlarmNotifier.showInteractiveNotification(context, notifId, alarmId,
                        kind != null ? kind : "general", title != null ? title : "تنبيه إيقاع اليوم",
                        body != null ? body : "", medId, doseTime, ExactAlarmScheduler.sanitizeSnoozeMinutes(snoozeMinutes),
                        fullScreen, fusionJson, silent),
                    () -> scheduleUnattendedAutoSnooze(context, notifId, alarmId, kind, title, body, medId, doseTime, fusionJson),
                    () -> AlarmAudioEngine.ringForAlarm(context, notifId, continuous, kind, testing ? fusionJson : SilencePolicy.nightFusion(context, kind, alarmId, fusionJson), alarmId, title, testing && key.isEmpty()),
                    AlarmFirePipeline::logFailure);
                if (silent) return;
                if (fullScreen && AlarmScreen.needsFallback(context)) {
                    AlarmScreen.launchAlarmCard(context, notifId, alarmId, kind != null ? kind : "general",
                            title != null ? title : "تنبيه إيقاع اليوم", body != null ? body : "", medId, doseTime,
                            snoozeMinutes, fusionJson);
                }
                CloudSignalClient.watchForRemoteDismiss(context, System.currentTimeMillis(),
                        new AlertIdentity(QuickActionProcessor.fusionOccurrenceKey(fusionJson), alarmId, kind, medId));
            } catch (Exception error) { logFailure("immediate", error); }
        }
    }

    /** Drops relayed water alerts whose cup was already logged and removed from the local schedule. */
    private static boolean isDroppedWaterRelay(Context context, String kind, String occurrenceKey, String alertId) {
        if (context == null || !"water".equals(kind)) return false;
        boolean hasWaterKey = (occurrenceKey != null && occurrenceKey.startsWith("water_"))
                || (alertId != null && alertId.startsWith("water_"));
        if (!hasWaterKey) return false;
        SharedPreferences prefs = context.getSharedPreferences(ReminderAlarmReceiver.PREFS_ALARMS, Context.MODE_PRIVATE);
        String cached = prefs.getString(ReminderAlarmReceiver.KEY_CACHED_SCHEDULE, "");
        if (cached == null || cached.trim().isEmpty()) return false;
        try {
            JSONArray arr = new JSONArray(cached);
            for (int i = 0; i < arr.length(); i++) {
                JSONObject item = arr.optJSONObject(i);
                if (item == null) continue;
                String itemId = item.optString("id", "");
                String itemOcc = item.optString("occurrenceKey", "");
                if (occurrenceKey != null && !occurrenceKey.isEmpty()
                        && (occurrenceKey.equals(itemOcc) || occurrenceKey.equals(itemId))) return false;
                if (alertId != null && !alertId.isEmpty()
                        && (alertId.equals(itemId) || alertId.equals(itemOcc))) return false;
            }
            return true;
        } catch (Exception ignored) { return false; }
    }

    /** Alert relayed from another device: keeps its key, sound family and silence rule. */
    static void triggerRemoteAlarm(
            Context context, String title, String body, String kind, int snoozeMinutes,
            String occurrenceKey, String alertId, String soundFamily, boolean muted, boolean testRing
    ) {
        if (!testRing && isDroppedWaterRelay(context, kind, occurrenceKey, alertId)) return;
        String fusionJson = "";
        try {
            fusionJson = QuickActionProcessor.fusionJsonFrom(new JSONObject()
                    .put("occurrenceKey", occurrenceKey != null ? occurrenceKey : "")
                    .put("soundFamily", soundFamily != null ? soundFamily : "")
                    .put("muted", muted));
        } catch (Exception ignored) {}
        String id = alertId != null && !alertId.isEmpty() ? alertId : occurrenceKey;
        fireImmediate(context, title, body, kind, true, snoozeMinutes, id, "", "", fusionJson, testRing);
    }

    /** ACTION_FIRE_ALARM: dedupe, silence rules, then ring, notify and relay. */
    static void onFire(Context context, int notifId, String alarmId, String kind, String title, String body,
            String medId, String doseTime, int snoozeMin, String fusionJson, AlertIdentity identity) {
        boolean snoozed = SnoozeStore.isSnoozeCode(notifId);
        if (snoozed) SnoozeStore.fired(context, notifId);
        if (MedicationDose.taken(context, kind, identity.occurrenceKey)) return;
        if (!snoozed && DirectBootAlarms.alreadyFired(context, kind, identity.occurrenceKey, alarmId)) return;
        String dedupeTitle = title != null && !title.trim().isEmpty() ? title : alarmId + ":" + kind;
        boolean duplicate = isDuplicateFire(identity.ref(), dedupeTitle);
        if (duplicate && !(snoozed && isSunlightAlert(identity.occurrenceKey, kind,
                QuickActionProcessor.soundFamilyFrom(fusionJson)))) return;
        // Silenced: no sound, wake, full screen or auto-snooze; the notification stays to be read.
        if (SilencePolicy.silences(context, kind, alarmId, fusionJson)) {
            try {
                AlarmDelivery.attempt("notification", () -> AlarmNotifier.showInteractiveNotification(context, notifId,
                        alarmId, kind, title, body, medId, doseTime, snoozeMin, false, fusionJson, true), AlarmFirePipeline::logFailure);
                String occ = identity.occurrenceKey.isEmpty() ? alarmId : identity.occurrenceKey;
                CloudSignalClient.sendAlarmTrigger(context, title, body, kind, snoozeMin, "", "", occ,
                        QuickActionProcessor.soundFamilyFrom(fusionJson), SilencePolicy.relaysMuted(context, kind, alarmId, fusionJson));
                DayRhythmSyncService.advanceScheduleIfExpired(context);
            } catch (Exception ignored) {}
            return;
        }

        boolean fullScreen = AlarmScreen.shouldShowFullScreenAlert(context);
        try {
            boolean isContinuous = !"water".equals(kind) || AlarmAudioEngine.getRingRepeats(context, kind) <= 0;
            AlarmDelivery.deliver(false, () -> AlarmNotifier.showInteractiveNotification(context, notifId, alarmId, kind, title, body,
                    medId, doseTime, snoozeMin, fullScreen, fusionJson, false),
                () -> scheduleUnattendedAutoSnooze(context, notifId, alarmId, kind, title, body, medId, doseTime, fusionJson),
                () -> AlarmAudioEngine.ringForAlarm(context, notifId, isContinuous, kind, SilencePolicy.nightFusion(context, kind, alarmId, fusionJson), alarmId, title, false),
                AlarmFirePipeline::logFailure);
            // Locked / screen off → full-screen card; unlocked + app open → instant in-app Glass card.
            if (fullScreen && AlarmScreen.needsFallback(context)) {
                AlarmScreen.launchAlarmCard(context, notifId, alarmId, kind, title, body, medId, doseTime, snoozeMin, fusionJson);
            } else if (!fullScreen) {
                AlarmScreen.deliverToForegroundWebView(alarmId, kind, title, body, medId, doseTime, snoozeMin, fusionJson, snoozed);
            }
            String trigOcc = QuickActionProcessor.fusionOccurrenceKey(fusionJson);
            if (trigOcc.isEmpty() && alarmId != null) trigOcc = alarmId;
            String trigEmoji = "";
            String trigSource = "";
            try {
                if (fusionJson != null && !fusionJson.isEmpty()) {
                    JSONObject fj = new JSONObject(fusionJson);
                    trigEmoji = fj.optString("habitEmoji", "");
                    trigSource = fj.optString("sourceLabel", "");
                }
            } catch (Exception ignored) {}
            CloudSignalClient.sendAlarmTrigger(context, title, body, kind, snoozeMin, trigEmoji, trigSource, trigOcc,
                    QuickActionProcessor.soundFamilyFrom(fusionJson), QuickActionProcessor.fusionMuted(fusionJson));
            // If the PC (or another device) stops this alert, stop it here too.
            CloudSignalClient.watchForRemoteDismiss(context, System.currentTimeMillis(), identity);
            DayRhythmSyncService.advanceScheduleIfExpired(context);
        } catch (Exception error) { logFailure("scheduled", error); }
    }
}
