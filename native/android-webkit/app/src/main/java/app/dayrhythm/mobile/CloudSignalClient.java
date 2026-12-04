package app.dayrhythm.mobile;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;

import okhttp3.Response;

import static app.dayrhythm.mobile.FirestoreSignalTransport.*;

/**
 * Phone ↔ PC "alarm dismissed" signal that works even when the app's WebView isn't running.
 *
 * - When an alert is stopped/snoozed on the phone, write users/{uid}.syncSignal
 *   {scope: alarm_dismiss} to Firestore (the PC app listens and stops its alert instantly).
 * - While an alert rings on the phone, poll that field every 3 s (max 5 min) and stop the phone's
 *   alert as soon as the PC (or another device) dismisses it.
 *
 * Auth lives in {@link FirebaseRestAuth} (Firestore rules already allow a syncSignal-only update),
 * REST transport in {@link FirestoreSignalTransport}, inbound side in
 * {@link RemoteDismissWatcher} and {@link RemoteSignalPoller}.
 */
public final class CloudSignalClient {
    private static final String TAG = "CloudSignalClient";
    public static final String CLIENT_ID = "device_mobile_native";

    static final ScheduledExecutorService EXEC = Executors.newSingleThreadScheduledExecutor();
    static final Handler MAIN = new Handler(Looper.getMainLooper());

    private static final java.util.Map<String, Long> DISMISSED_AT = new java.util.concurrent.ConcurrentHashMap<>();
    private static volatile String lastSentBatteryKey = null;
    private static volatile long lastBatteryCommitMs = 0L;

    private CloudSignalClient() {
    }

    /** Remembers an answered key / id so a trigger still being sent for it is dropped. */
    static void noteDismissed(String ref) {
        if (ref == null || ref.isEmpty()) return;
        long now = System.currentTimeMillis();
        if (DISMISSED_AT.size() > 100) DISMISSED_AT.entrySet().removeIf(e -> now - e.getValue() > 600_000L);
        DISMISSED_AT.put(ref, now);
    }

    private static boolean dismissedSince(String ref, long sinceMs) {
        Long at = ref == null || ref.isEmpty() ? null : DISMISSED_AT.get(ref);
        return at != null && at >= sinceMs;
    }

    /** Another device answered an alert: close only the matching one here and in the page. */
    static void applyRemoteDismiss(Context context, String occurrenceKey, String alertId, String action, long tsMs) {
        final Context app = context.getApplicationContext();
        noteDismissed(occurrenceKey);
        noteDismissed(alertId);
        MAIN.post(() -> {
            ReminderAlarmReceiver.dismissMatching(app, occurrenceKey, alertId, action, tsMs);
            ReminderAlarmReceiver.notifyWebDismissed(occurrenceKey, alertId, action);
        });
    }

    /** {apiKey, projectId, databaseId, uid, refreshToken, idToken} from the web app. */
    public static void saveAuth(Context context, String json) {
        try {
            FirebaseRestAuth.saveAuth(context, json);
            DayRhythmSyncService.reconnectWebSocketIfNeeded(context);
        } catch (Exception e) {
            Log.w(TAG, "saveAuth failed: " + describe(e));
        }
    }

    public static String getSavedUid(Context context) {
        if (context == null) return "";
        JSONObject auth = FirebaseRestAuth.readAuth(context.getApplicationContext());
        return auth != null ? auth.optString("uid", "") : "";
    }

    /**
     * Phone stopped/snoozed an alert → tell the PC instantly (<100ms). identity null = everything.
     * A snooze names the card by alertId only, so receivers never mark the occurrence as answered.
     */
    static void sendAlarmDismiss(Context context, String action, AlertIdentity identity, String hydrationDateKey, String waterOpId) {
        final Context app = context.getApplicationContext();
        final String act = action == null || action.isEmpty() ? "native_dismiss" : action;
        final String kind = identity != null ? identity.kind : "";
        final String alertId = identity != null && !identity.signalAlertId().isEmpty() ? identity.signalAlertId() : "all";
        final String occurrenceKey = identity == null || act.contains("snooze") ? "" : identity.occurrenceKey;
        DayRhythmSyncService.sendSpircDismiss(app, act, alertId, occurrenceKey, hydrationDateKey, waterOpId);
        EXEC.execute(() -> {
            try {
                JSONObject auth = FirebaseRestAuth.readAuth(app);
                if (auth == null) return;
                String token = FirebaseRestAuth.getIdToken(app, auth);
                long now = System.currentTimeMillis();
                String opId = "nat_dism_" + Long.toString(now, 36);
                JSONObject extraFields = new JSONObject()
                        .put("alertId", stringValue(alertId))
                        .put("occurrenceKey", stringValue(occurrenceKey));
                if ("water".equals(kind) || "charge".equals(kind)) extraFields.put("kind", stringValue(kind));
                if (hydrationDateKey != null && !hydrationDateKey.isEmpty()) {
                    extraFields.put("hydrationDateKey", stringValue(hydrationDateKey));
                }
                if (waterOpId != null && !waterOpId.isEmpty()) {
                    extraFields.put("waterOpId", stringValue(waterOpId));
                }
                JSONObject extraValue = new JSONObject().put("mapValue", new JSONObject().put("fields", extraFields));

                JSONObject sigFields = new JSONObject()
                        .put("opId", stringValue(opId))
                        .put("clientId", stringValue(CLIENT_ID))
                        .put("scope", stringValue("alarm_dismiss"))
                        .put("action", stringValue(act))
                        .put("timestampMs", intValue(now))
                        .put("extra", extraValue);
                JSONObject write1 = new JSONObject()
                        .put("update", new JSONObject()
                                .put("name", docName(auth))
                                .put("fields", new JSONObject().put("syncSignal",
                                        new JSONObject().put("mapValue", new JSONObject().put("fields", sigFields)))))
                        .put("updateMask", new JSONObject().put("fieldPaths", new JSONArray().put("syncSignal")));

                // Standalone commit for write1 (users/{uid}.syncSignal)
                commit(auth, token, write1, "syncSignal");

                JSONObject liveFields = new JSONObject()
                        .put("opId", stringValue(opId))
                        .put("sessionId", stringValue(opId))
                        .put("clientId", stringValue(CLIENT_ID))
                        .put("status", stringValue("dismissed"))
                        .put("dismissedBy", stringValue(CLIENT_ID))
                        .put("dismissedByDeviceId", stringValue(CLIENT_ID))
                        .put("dismissedAtMs", intValue(now))
                        .put("type", stringValue("alarm_dismiss"))
                        .put("action", stringValue(act))
                        .put("alertId", stringValue(alertId))
                        .put("occurrenceKey", stringValue(occurrenceKey))
                        .put("timestampMs", intValue(now))
                        .put("updatedAtMs", intValue(now))
                        .put("extra", extraValue);
                // Standalone commit for write2 (users/{uid}/sync/live) - no updateMask so it upserts without 404
                commit(auth, token, new JSONObject()
                        .put("update", new JSONObject()
                                .put("name", docName(auth) + "/sync/live")
                                .put("fields", liveFields)), "live");
            } catch (Exception e) {
                Log.e(TAG, "sendAlarmDismiss error", e);
            }
        });
    }

    /** Phone fired an exact native alarm → tell the PC to show its card in the exact same millisecond (<100ms). */
    static void sendAlarmTrigger(Context context, String title, String bodyText, String kind, int snoozeMinutes,
                                 String privacyEmoji, String sourceLabel, String occurrenceKey,
                                 String soundFamily, boolean muted) {
        final Context app = context.getApplicationContext();
        final long triggeredAtMs = System.currentTimeMillis();
        DayRhythmSyncService.sendSpircTrigger(app, title, bodyText, kind, snoozeMinutes, triggeredAtMs,
                privacyEmoji, sourceLabel, occurrenceKey, soundFamily, muted);
        EXEC.execute(() -> {
            try {
                if (dismissedSince(occurrenceKey, triggeredAtMs)) return;
                JSONObject auth = FirebaseRestAuth.readAuth(app);
                if (auth == null) return;
                String token = FirebaseRestAuth.getIdToken(app, auth);
                if (dismissedSince(occurrenceKey, triggeredAtMs)) return;
                long now = System.currentTimeMillis();
                String opId = "nat_trig_" + Long.toString(now, 36);

                JSONObject extraFields = new JSONObject()
                        .put("title", stringValue(title != null ? title : "تنبيه إيقاع اليوم"))
                        .put("body", stringValue(bodyText))
                        .put("kind", stringValue(kind != null ? kind : "general"))
                        .put("snoozeMinutes", intValue(snoozeMinutes))
                        .put("alertId", stringValue(occurrenceKey))
                        .put("occurrenceKey", stringValue(occurrenceKey))
                        .put("soundFamily", stringValue(soundFamily))
                        .put("muted", new JSONObject().put("booleanValue", muted))
                        .put("privacyEmoji", stringValue(privacyEmoji))
                        .put("sourceLabel", stringValue(sourceLabel));

                JSONObject sigFields = new JSONObject()
                        .put("opId", stringValue(opId))
                        .put("clientId", stringValue(CLIENT_ID))
                        .put("scope", stringValue("alarm_trigger"))
                        .put("action", stringValue("trigger"))
                        .put("timestampMs", intValue(now))
                        .put("extra", new JSONObject().put("mapValue", new JSONObject().put("fields", extraFields)));
                commit(auth, token, new JSONObject()
                        .put("update", new JSONObject()
                                .put("name", docName(auth))
                                .put("fields", new JSONObject().put("syncSignal",
                                        new JSONObject().put("mapValue", new JSONObject().put("fields", sigFields)))))
                        .put("updateMask", new JSONObject().put("fieldPaths", new JSONArray().put("syncSignal"))), "syncSignal");

                // The live doc carries the same payload top-level.
                JSONObject liveFields = new JSONObject(extraFields.toString())
                        .put("opId", stringValue(opId))
                        .put("sessionId", stringValue(opId))
                        .put("clientId", stringValue(CLIENT_ID))
                        .put("originClientId", stringValue(CLIENT_ID))
                        .put("originDeviceId", stringValue(CLIENT_ID))
                        .put("status", stringValue("ringing"))
                        .put("startedAtMs", intValue(now))
                        .put("originTimestampMs", intValue(now))
                        .put("type", stringValue("alarm_trigger"))
                        .put("action", stringValue("trigger"))
                        .put("timestampMs", intValue(now))
                        .put("updatedAtMs", intValue(now))
                        .put("extra", new JSONObject().put("mapValue", new JSONObject().put("fields", extraFields)));
                commit(auth, token, new JSONObject()
                        .put("update", new JSONObject()
                                .put("name", docName(auth) + "/sync/live")
                                .put("fields", liveFields)), "live");
            } catch (Exception e) {
                Log.w(TAG, "sendAlarmTrigger failed: " + describe(e));
            }
        });
    }

    /**
     * Publishes mobile battery telemetry to Firestore users/{uid}.phoneBattery via REST commit.
     * Keeps PC capsule and dashboard in sync live even when the phone app is closed and screen off.
     */
    public static void publishBatteryTelemetry(Context context, int level, boolean charging, int etaMinutes, int limit) {
        final Context app = context.getApplicationContext();
        final long now = System.currentTimeMillis();
        final String dedupeKey = level + ":" + (charging ? "1" : "0") + ":" + limit + ":" + (etaMinutes > 0 ? etaMinutes : 0);
        if (dedupeKey.equals(lastSentBatteryKey) && now - lastBatteryCommitMs < 180_000L) {
            return;
        }
        lastSentBatteryKey = dedupeKey;
        lastBatteryCommitMs = now;

        EXEC.execute(() -> {
            try {
                JSONObject auth = FirebaseRestAuth.readAuth(app);
                if (auth == null) return;
                String token = FirebaseRestAuth.getIdToken(app, auth);

                JSONObject batFields = new JSONObject()
                        .put("levelPct", new JSONObject().put("integerValue", String.valueOf(Math.max(0, Math.min(100, level)))))
                        .put("charging", new JSONObject().put("booleanValue", charging))
                        .put("chargeLimitPct", new JSONObject().put("integerValue", String.valueOf(Math.max(60, Math.min(100, limit)))))
                        .put("deviceLabel", new JSONObject().put("stringValue", "OnePlus 12R"))
                        .put("updatedAtMs", new JSONObject().put("integerValue", String.valueOf(now)));
                if (etaMinutes >= 0) {
                    batFields.put("chargeTimeRemainingMin", new JSONObject().put("integerValue", String.valueOf(etaMinutes)));
                }

                JSONObject write = new JSONObject()
                        .put("update", new JSONObject()
                                .put("name", docName(auth))
                                .put("fields", new JSONObject().put("phoneBattery",
                                        new JSONObject().put("mapValue", new JSONObject().put("fields", batFields)))))
                        .put("updateMask", new JSONObject().put("fieldPaths", new JSONArray().put("phoneBattery")))
                        .put("updateTransforms", new JSONArray().put(new JSONObject()
                                .put("fieldPath", "updatedAt")
                                .put("setToServerValue", "REQUEST_TIME")));
                try (Response res = postCommit(auth, token, write)) {
                    if (res.isSuccessful()) {
                        lastSentBatteryKey = dedupeKey;
                        lastBatteryCommitMs = now;
                    }
                }
            } catch (Exception e) {
                Log.w(TAG, "publishBatteryTelemetry failed: " + describe(e));
            }
        });
    }

    /** Alert started on the phone → stop it here as soon as another device dismisses it (<500ms). */
    static void watchForRemoteDismiss(Context context, long firedAtMs, AlertIdentity ringing) {
        RemoteDismissWatcher.watchForRemoteDismiss(context, firedAtMs, ringing);
    }

    public static void stopWatching() {
        RemoteDismissWatcher.stopWatching();
    }

    /**
     * Periodic background check for real-time alarm triggers, dismissals, and PC-scheduled alarms.
     * Invoked periodically by DayRhythmSyncService so alerts ring immediately even when WebView is frozen.
     */
    public static void pollRemoteSignals(Context context) {
        RemoteSignalPoller.pollRemoteSignals(context);
    }
}
