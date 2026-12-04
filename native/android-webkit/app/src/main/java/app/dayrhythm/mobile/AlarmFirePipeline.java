package app.dayrhythm.mobile;

import android.content.Context;

import org.json.JSONObject;

/** Every path that makes an alert ring: scheduled, live and relayed. */
final class AlarmFirePipeline {
    private AlarmFirePipeline() {
    }

    private static final java.util.Map<String, Long> RECENT_FIRED_KEYS = new java.util.concurrent.ConcurrentHashMap<>();

    // Shorter than the smallest snooze re-fire (5 min), long enough for the scheduled, live and relayed paths.
    private static final long KEY_DEDUPE_MS = 240_000L;
    private static final long TITLE_DEDUPE_MS = 90_000L;

    private static boolean firedWithin(String entry, long windowMs, long now) {
        Long prev = RECENT_FIRED_KEYS.get(entry);
        return prev != null && now - prev < windowMs;
    }

    /**
     * One ring per occurrence across every fire path. Keyed alarms dedupe by occurrenceKey; the title is
     * only compared when one of the two fires has no key.
     */
    static synchronized boolean isDuplicateFire(String occurrenceKey, String title) {
        long now = System.currentTimeMillis();
        String t = title != null ? title.replaceAll("\\s+", " ").trim() : "";
        boolean keyed = occurrenceKey != null && !occurrenceKey.isEmpty();
        if (keyed) {
            if (firedWithin("occ:" + occurrenceKey, KEY_DEDUPE_MS, now)
                    || firedWithin("unkeyed:" + t, TITLE_DEDUPE_MS, now)) return true;
            RECENT_FIRED_KEYS.put("occ:" + occurrenceKey, now);
        } else {
            if (t.isEmpty()) return false;
            if (firedWithin("title:" + t, TITLE_DEDUPE_MS, now)) return true;
            RECENT_FIRED_KEYS.put("unkeyed:" + t, now);
        }
        RECENT_FIRED_KEYS.put("title:" + t, now);
        if (RECENT_FIRED_KEYS.size() > 80) {
            RECENT_FIRED_KEYS.entrySet().removeIf(e -> now - e.getValue() > KEY_DEDUPE_MS);
        }
        return false;
    }

    /** A page dismissal lets unkeyed alarms ring again; keyed entries stay. */
    static void forgetUnkeyedFires() {
        RECENT_FIRED_KEYS.keySet().removeIf(k -> !k.startsWith("occ:"));
    }

    static void scheduleUnattendedAutoSnooze(
            Context context,
            int notifId,
            String alarmId,
            String kind,
            String title,
            String body,
            String medId,
            String doseTime,
            String fusionJson
    ) {
        if (context == null) return;
        final Context app = context.getApplicationContext();
        final AlertIdentity identity = new AlertIdentity(QuickActionProcessor.fusionOccurrenceKey(fusionJson), alarmId, kind, medId);
        // No notification timeout: Android reports it through the delete intent, which would read as "stop".
        SnoozeStore.arm(notifId, 60_000L, () -> {
            ActiveAlertCloser.closeAlert(app, notifId);
            // The web card has no timer of its own on Android: release it (and its queue) by key.
            QuickActionProcessor.notifyWebDismissed("", identity.signalAlertId(), "auto_snooze");
            if ("charge".equals(kind) || "water".equals(kind)) return; // close only
            if (QuickActionProcessor.soundFamilyFrom(fusionJson).matches("sunrise|noon_sun|sunset|sunlight_end") && String.valueOf(kind).matches("event|general")) return; // sunlight: no 5-min repeat
            long retryAtMs = System.currentTimeMillis() + 5L * 60_000L;
            SnoozeStore.schedule(
                    app,
                    notifId,
                    alarmId != null ? alarmId : ("autosnooze_" + notifId),
                    kind != null ? kind : "general",
                    title != null ? title : "تذكير · إيقاع اليوم",
                    body != null ? body : "إعادة تنبيه تلقائية بعد 5 دقائق",
                    medId != null ? medId : "",
                    doseTime != null ? doseTime : "",
                    retryAtMs,
                    5,
                    fusionJson
            );
        });
    }

    public static void triggerImmediateNativeAlarm(
            Context context,
            String title,
            String body,
            String kind,
            boolean continuous,
            int snoozeMinutes
    ) {
        triggerImmediateNativeAlarm(context, title, body, kind, continuous, snoozeMinutes, null, "", "", "");
    }

    /** Full-payload immediate path: alarmId / medId / doseTime / fusion blob (habit + occurrenceKey) reach "تم" intact. */
    public static void triggerImmediateNativeAlarm(
            Context context,
            String title,
            String body,
            String kind,
            boolean continuous,
            int snoozeMinutes,
            String alarmIdIn,
            String medIdIn,
            String doseTimeIn,
            String fusionJsonIn
    ) {
        if (context == null) return;
        final String medId = medIdIn != null ? medIdIn : "";
        final String doseTime = doseTimeIn != null ? doseTimeIn : "";
        final String fusionJson = fusionJsonIn != null ? fusionJsonIn : "";
        if (isDuplicateFire(QuickActionProcessor.fusionOccurrenceKey(fusionJson), title)) {
            if (QuickActionProcessor.fusionMuted(fusionJson)) AlarmAudioEngine.stopRinging();
            return;
        }

        // The charge alarm is raised natively, so the page cannot silence it. Other kinds arrive already decided.
        if ("charge".equals(kind) && SilencePolicy.silences(context, kind, alarmIdIn, fusionJson)) {
            try {
                int notifId = 7100 + Math.abs((title != null ? title : "alarm").hashCode() % 1000);
                AlarmNotifier.showInteractiveNotification(context, notifId, "live_" + notifId, kind, title, body, medId, doseTime,
                        ExactAlarmScheduler.sanitizeSnoozeMinutes(snoozeMinutes), false, fusionJson, true);
            } catch (Exception ignored) {
            }
            return;
        }

        boolean fullScreen = AlarmScreen.shouldShowFullScreenAlert(context);
        if (fullScreen) AlarmScreen.wakeScreen(context, "DayRhythm:ImmediateAlarmWakeLock");

        try {
            int notifId = 7100 + Math.abs((title != null ? title : "alarm").hashCode() % 1000);
            final String alarmId = alarmIdIn != null && !alarmIdIn.isEmpty() ? alarmIdIn : "live_" + notifId;
            AlarmAudioEngine.ringForAlarm(context, notifId, continuous, kind, fusionJson);
            AlarmNotifier.showInteractiveNotification(
                    context,
                    notifId,
                    alarmId,
                    kind != null ? kind : "general",
                    title != null ? title : "تنبيه إيقاع اليوم",
                    body != null ? body : "",
                    medId,
                    doseTime,
                    ExactAlarmScheduler.sanitizeSnoozeMinutes(snoozeMinutes),
                    fullScreen,
                    fusionJson,
                    false
            );
            if (fullScreen) {
                AlarmScreen.launchAlarmCard(
                        context,
                        notifId,
                        alarmId,
                        kind != null ? kind : "general",
                        title != null ? title : "تنبيه إيقاع اليوم",
                        body != null ? body : "",
                        medId,
                        doseTime,
                        snoozeMinutes,
                        fusionJson
                );
            }
            scheduleUnattendedAutoSnooze(
                    context,
                    notifId,
                    alarmId,
                    kind != null ? kind : "general",
                    title != null ? title : "تنبيه إيقاع اليوم",
                    body != null ? body : "",
                    medId,
                    doseTime,
                    fusionJson
            );
            CloudSignalClient.watchForRemoteDismiss(context, System.currentTimeMillis(),
                    new AlertIdentity(QuickActionProcessor.fusionOccurrenceKey(fusionJson), alarmId, kind, medId));
        } catch (Exception ignored) {
        }
    }

    /** Alert relayed from another device: keeps its key, sound family and silence rule. */
    static void triggerRemoteAlarm(
            Context context, String title, String body, String kind, int snoozeMinutes,
            String occurrenceKey, String alertId, String soundFamily, boolean muted
    ) {
        String fusionJson = "";
        try {
            fusionJson = QuickActionProcessor.fusionJsonFrom(new JSONObject()
                    .put("occurrenceKey", occurrenceKey != null ? occurrenceKey : "")
                    .put("soundFamily", soundFamily != null ? soundFamily : "")
                    .put("muted", muted));
        } catch (Exception ignored) {
        }
        String id = occurrenceKey != null && !occurrenceKey.isEmpty() ? occurrenceKey : alertId;
        triggerImmediateNativeAlarm(context, title, body, kind, true, snoozeMinutes, id, "", "", fusionJson);
    }

    /** ACTION_FIRE_ALARM: dedupe, silence rules, then ring, notify and relay. */
    static void onFire(Context context, int notifId, String alarmId, String kind, String title, String body,
            String medId, String doseTime, int snoozeMin, String fusionJson, AlertIdentity identity) {
        SnoozeStore.fired(context, notifId);
        String dedupeTitle = title != null && !title.trim().isEmpty() ? title : alarmId + ":" + kind;
        if (isDuplicateFire(identity.occurrenceKey, dedupeTitle)) return;

        // Silenced: no sound, wake, full screen or auto-snooze; the notification stays to be read.
        if (SilencePolicy.silences(context, kind, alarmId, fusionJson)) {
            try {
                AlarmNotifier.showInteractiveNotification(context, notifId, alarmId, kind, title, body, medId, doseTime, snoozeMin, false, fusionJson, true);
                String occ = identity.occurrenceKey.isEmpty() ? alarmId : identity.occurrenceKey;
                CloudSignalClient.sendAlarmTrigger(context, title, body, kind, snoozeMin, "", "", occ,
                        QuickActionProcessor.soundFamilyFrom(fusionJson), true);
                DayRhythmSyncService.advanceScheduleIfExpired(context);
            } catch (Exception ignored) {
            }
            return;
        }

        boolean fullScreen = AlarmScreen.shouldShowFullScreenAlert(context);
        if (fullScreen) AlarmScreen.wakeScreen(context, "DayRhythm:AlarmWakeLock");
        try {
            // Play distinct per-category sound continuously with repeating vibration pulses
            boolean isContinuous = !"water".equals(kind) || AlarmAudioEngine.getRingRepeats(context, kind) <= 0;
            AlarmAudioEngine.ringForAlarm(context, notifId, isContinuous, kind, fusionJson);
            AlarmNotifier.showInteractiveNotification(context, notifId, alarmId, kind, title, body, medId, doseTime, snoozeMin, fullScreen, fusionJson, false);

            // Launch desktop-style AlarmActivity card only when screen is off or device is locked
            if (fullScreen) {
                AlarmScreen.launchAlarmCard(context, notifId, alarmId, kind, title, body, medId, doseTime, snoozeMin, fusionJson);
            }

            // Unanswered after 1 minute: close it and re-ring in 5 minutes (water / charge only close).
            scheduleUnattendedAutoSnooze(context, notifId, alarmId, kind, title, body, medId, doseTime, fusionJson);

            // Spotify Connect: Ultra-low latency LAN broadcast + cloud trigger (<5ms local)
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
            } catch (Exception ignored) {
            }
            CloudSignalClient.sendAlarmTrigger(context, title, body, kind, snoozeMin, trigEmoji, trigSource, trigOcc,
                    QuickActionProcessor.soundFamilyFrom(fusionJson), QuickActionProcessor.fusionMuted(fusionJson));

            // If the PC (or another device) stops this alert, stop it here too.
            CloudSignalClient.watchForRemoteDismiss(context, System.currentTimeMillis(), identity);

            // Immediately advance the background Live Alerts countdown to the next scheduled event
            DayRhythmSyncService.advanceScheduleIfExpired(context);
        } catch (Exception ignored) {
        }
    }
}
