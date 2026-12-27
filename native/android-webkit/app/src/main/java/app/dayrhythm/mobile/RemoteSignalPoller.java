package app.dayrhythm.mobile;

import android.content.Context;
import android.util.Log;

import org.json.JSONObject;

import okhttp3.Request;
import okhttp3.Response;

import static app.dayrhythm.mobile.CloudSignalClient.CLIENT_ID;
import static app.dayrhythm.mobile.FirestoreSignalTransport.*;

/** Inbound side of {@link CloudSignalClient}: periodic signal poll. */
final class RemoteSignalPoller {
    private static final String TAG = "CloudSignalClient";

    /** Shared with {@link RemoteDismissWatcher} so one dismissal is applied once. */
    static volatile String lastHandledDismissOpId = "";
    private static volatile String lastHandledOpId = null;
    private static volatile long lastHandledTriggerMs = 0L;

    private RemoteSignalPoller() {
    }

    /** Hands a remote trigger to the page (foreground) or rings natively, keeping key, kind and silence rule. */
    private static void relayTrigger(Context app, JSONObject payload) {
        String emoji = getFirestoreString(payload, "privacyEmoji", "");
        String rawTitle = getFirestoreString(payload, "title", "تنبيه إيقاع اليوم");
        String title = !emoji.isEmpty() && !rawTitle.contains(emoji) ? emoji + " " + rawTitle : rawTitle;
        String body = getFirestoreString(payload, "body", "");
        String kind = getFirestoreString(payload, "kind", "general");
        int snoozeMin = getFirestoreInt(payload, "snoozeMinutes", 5);
        String sourceLabel = getFirestoreString(payload, "sourceLabel", "");
        String occurrenceKey = getFirestoreString(payload, "occurrenceKey", "");
        String alertId = getFirestoreString(payload, "alertId", "");
        String soundFamily = getFirestoreString(payload, "soundFamily", "");
        boolean muted = getFirestoreBool(payload, "muted");
        // Keyless relayed alerts cannot be deduped: only explicit test rings pass.
        boolean testRing = "test_ring".equals(getFirestoreString(payload, "action", ""));
        if (occurrenceKey.isEmpty() && !testRing) return;
        // The phone's own habit alarm is authoritative; a PC ring may come from a stale slot.
        if (("habit".equals(kind) || occurrenceKey.startsWith("habit_")) && PcScheduleGate.phoneOwnsHabits(app)) return;
        CloudSignalClient.MAIN.post(() -> {
            if (MainActivity.isInForeground && MainActivity.activeInstance != null && !MainActivity.activeInstance.isFinishing()) {
                try {
                    TestRing.expect(testRing, occurrenceKey, title);
                    JSONObject detail = new JSONObject()
                            .put("title", title)
                            .put("body", body)
                            .put("kind", kind)
                            .put("privacyEmoji", emoji)
                            .put("sourceLabel", sourceLabel)
                            .put("occurrenceKey", occurrenceKey)
                            .put("soundFamily", soundFamily)
                            .put("bypassSanctuary", testRing)
                            .put("muted", muted);
                    MainActivity.activeInstance.evaluateJavascriptInWebView(
                            "window.dispatchEvent(new CustomEvent('dayrhythm:cloud-alert-trigger', { detail: " + detail + " }));"
                    );
                } catch (Exception e) {
                    Log.w(TAG, "relayTrigger to WebView failed: " + describe(e));
                }
            } else {
                ReminderAlarmReceiver.triggerRemoteAlarm(
                        app, title, body, kind, snoozeMin, occurrenceKey, alertId, soundFamily, muted, testRing);
            }
        });
    }

    /** One poll pass: live bus, syncSignal fallback, then PC-scheduled alarms. */
    static void pollRemoteSignals(Context context) {
        poll(context, false);
    }

    static void pollScheduleOnly(Context context) {
        poll(context, true);
    }

    private static void poll(Context context, boolean scheduleOnly) {
        final Context app = context.getApplicationContext();
        CloudSignalClient.EXEC.execute(() -> {
            try {
                JSONObject auth = FirebaseRestAuth.readAuth(app);
                if (auth == null) return;
                String token = FirebaseRestAuth.getIdToken(app, auth);
                if (scheduleOnly) {
                    fetchSchedule(app, auth, token);
                    return;
                }
                long now = System.currentTimeMillis();

                // Priority 1: Check users/{uid}/sync/live (fast-path bus carrying rich metadata)
                Request reqLive = getRequest(auth, token, "/sync/live");
                boolean handledFromLive = false;
                try (Response res = HTTP.newCall(reqLive).execute()) {
                    if (res.isSuccessful() && res.body() != null) {
                        JSONObject doc = new JSONObject(res.body().string());
                        JSONObject docFields = doc.optJSONObject("fields");
                        if (docFields != null) {
                            String status = getFirestoreString(docFields, "status", "");
                            String type = getFirestoreString(docFields, "type", "");
                            String client = getFirestoreString(docFields, "clientId", "");
                            String originDeviceId = getFirestoreString(docFields, "originDeviceId", getFirestoreString(docFields, "originClientId", client));
                            String dismissedBy = getFirestoreString(docFields, "dismissedByDeviceId", getFirestoreString(docFields, "dismissedBy", client));
                            String opId = getFirestoreString(docFields, "opId", "");
                            String sessionId = getFirestoreString(docFields, "sessionId", opId);
                            long startTs = getFirestoreLong(docFields, "originTimestampMs", getFirestoreLong(docFields, "startedAtMs", getFirestoreLong(docFields, "timestampMs", 0L)));

                            boolean isDismissed = "dismissed".equals(status) || "alarm_dismiss".equals(type);
                            boolean isRinging = "ringing".equals(status) || "alarm_trigger".equals(type);

                            if (isDismissed) {
                                handledFromLive = true;
                                long dTs = getFirestoreLong(docFields, "dismissedAtMs", getFirestoreLong(docFields, "timestampMs", 0L));
                                String dKey = !opId.isEmpty() ? opId : ("live_" + dTs + "_" + dismissedBy);
                                if (!CLIENT_ID.equals(dismissedBy) && !dKey.equals(lastHandledDismissOpId)) {
                                    if (dTs == 0L || Math.abs(now - dTs) <= 300_000L) {
                                        lastHandledDismissOpId = dKey;
                                        Log.d(TAG, "Poll found remote dismiss from " + dismissedBy);
                                        CloudSignalClient.applyRemoteDismiss(app, signalString(docFields, "occurrenceKey"),
                                                signalString(docFields, "alertId"), getFirestoreString(docFields, "action", ""), dTs);
                                    }
                                }
                            } else if (isRinging) {
                                handledFromLive = true;
                                boolean isFromRemote = !CLIENT_ID.equals(originDeviceId);
                                boolean isFresh = (startTs > 0L && Math.abs(now - startTs) <= 60_000L);
                                if (isFromRemote && isFresh && !sessionId.equals(lastHandledOpId)) {
                                    lastHandledOpId = sessionId;
                                    lastHandledTriggerMs = startTs > 0L ? startTs : now;

                                    JSONObject payload = docFields;
                                    if (getFirestoreString(docFields, "title", "").isEmpty()) {
                                        JSONObject nested = extraOf(docFields);
                                        JSONObject inner = extraOf(nested);
                                        if (inner != null) payload = inner;
                                        else if (nested != null) payload = nested;
                                    }
                                    relayTrigger(app, payload);
                                }
                            }
                        }
                    }
                } catch (Throwable t) {
                    Log.w(TAG, "pollRemoteSignals live check failed: " + describe(t));
                }

                // Priority 2: Fallback check users/{uid}?mask.fieldPaths=syncSignal
                if (!handledFromLive) {
                    Request reqSig = getRequest(auth, token, "?mask.fieldPaths=syncSignal");
                    try (Response res = HTTP.newCall(reqSig).execute()) {
                        if (res.isSuccessful() && res.body() != null) {
                            JSONObject sf = syncSignalFields(new JSONObject(res.body().string()));
                            if (sf != null) {
                                String scope = getFirestoreString(sf, "scope", "");
                                String client = getFirestoreString(sf, "clientId", "");
                                String opId = getFirestoreString(sf, "opId", "");
                                long ts = getFirestoreLong(sf, "timestampMs", 0L);

                                if (!CLIENT_ID.equals(client)) {
                                    if ("alarm_trigger".equals(scope)) {
                                        boolean isRecent = (ts > 0L && Math.abs(now - ts) <= 60_000L);
                                        if (isRecent && !opId.equals(lastHandledOpId)) {
                                            lastHandledOpId = opId;
                                            lastHandledTriggerMs = ts > 0L ? ts : now;
                                            JSONObject payload = extraOf(sf);
                                            relayTrigger(app, payload != null ? payload : sf);
                                        }
                                    } else if ("alarm_dismiss".equals(scope)) {
                                        boolean isRecent = (ts > 0L && Math.abs(now - ts) <= 300_000L);
                                        String dKey = !opId.isEmpty() ? opId : ("sig_" + ts + "_" + client);
                                        if (isRecent && !dKey.equals(lastHandledDismissOpId)) {
                                            lastHandledDismissOpId = dKey;
                                            CloudSignalClient.applyRemoteDismiss(app, signalString(sf, "occurrenceKey"),
                                                    signalString(sf, "alertId"), getFirestoreString(sf, "action", ""), ts);
                                        }
                                    }
                                }
                            }
                        }
                    } catch (Throwable t) {
                        Log.w(TAG, "pollRemoteSignals syncSignal check failed: " + describe(t));
                    }
                }

                fetchSchedule(app, auth, token);
            } catch (Throwable t) {
                Log.w(TAG, "pollRemoteSignals failed: " + describe(t));
            }
        });
    }

    private static void fetchSchedule(Context app, JSONObject auth, String token) throws Exception {
        Request reqAlarms = getRequest(auth, token, "/sync/scheduled_alarms");
        try (Response res = HTTP.newCall(reqAlarms).execute()) {
            if (res.isSuccessful() && res.body() != null) {
                JSONObject doc = new JSONObject(res.body().string());
                JSONObject fields = doc.optJSONObject("fields");
                if (fields != null) {
                    String alarmsJson = getFirestoreString(fields, "alarmsJson", "");
                    String habitScheduleJson = getFirestoreString(fields, "habitScheduleJson", "");
                    String originClientId = getFirestoreString(fields, "originClientId", "");
                    long updatedAt = getFirestoreLong(fields, "updatedAtMs", 0L);
                    if (!alarmsJson.isEmpty() && !CLIENT_ID.equals(originClientId)) {
                        ExactAlarmScheduler.schedulePcBatchFromJson(app, alarmsJson, updatedAt, habitScheduleJson);
                    }
                }
            }
        } catch (Throwable t) {
            Log.w(TAG, "pollRemoteSignals scheduled_alarms check failed: " + describe(t));
        }
    }
}
