package app.dayrhythm.mobile;

import android.content.Intent;
import android.util.Log;

import org.json.JSONObject;

/** Routes inbound Spirc messages (main thread) to native alarms, the WebView or a local broadcast. */
final class SpircFrameDispatcher {
    private static final String TAG = DayRhythmSyncService.TAG;

    private final DayRhythmSyncService service;

    SpircFrameDispatcher(DayRhythmSyncService service) {
        this.service = service;
    }

    /** Delivers a binary Spirc frame to the foreground/backgrounded WebView; no-op when no WebView is alive. */
    private void forwardSpircFrameToWebView(byte[] raw, String uid, String socketUrl) {
        MainActivity activity = MainActivity.activeInstance;
        if (activity == null || activity.isFinishing() || uid == null || raw == null || raw.length == 0) return;
        String b64 = android.util.Base64.encodeToString(raw, android.util.Base64.NO_WRAP);
        activity.evaluateJavascriptInWebView(
                "window.dispatchEvent(new CustomEvent('dayrhythm:spirc-frame', { detail: { uid: "
                        + JSONObject.quote(uid) + ", socketUrl: " + JSONObject.quote(socketUrl)
                        + ", bytes: " + JSONObject.quote(b64) + " } }));"
        );
    }

    void onBinaryFrame(SpircWireCodec.SpircFrame frame, byte[] raw, String uid, String socketUrl) {
        if (uid == null || !uid.equals(CloudSignalClient.getSavedUid(service))) return;
        if (CloudSignalClient.CLIENT_ID.equals(frame.clientId)) return;
        service.outbound.observeLamportSeq(frame.lamportSeq);

        if (frame.action == SpircWireCodec.ACTION_DISMISS_ALARM) {
            long dTs = frame.timestampMs > 0L ? frame.timestampMs : System.currentTimeMillis();
            JSONObject dismiss;
            try {
                dismiss = new JSONObject(frame.payloadAsUtf8());
            } catch (Exception e) {
                dismiss = new JSONObject();
            }
            CloudSignalClient.applyRemoteDismiss(service,
                    dismiss.optString("occurrenceKey", ""), dismiss.optString("alertId", ""),
                    dismiss.optString("action", ""), dTs);
            return;
        }

        if (frame.action == SpircWireCodec.ACTION_UPSERT && frame.entityKind == SpircWireCodec.ENTITY_ALARM) {
            try {
                String jsonText = frame.payloadAsUtf8();
                if (jsonText.isEmpty()) return;
                JSONObject json = new JSONObject(jsonText);
                String title = json.optString("title", "تنبيه إيقاع اليوم");
                String body = json.optString("body", "");
                String kind = json.optString("kind", "general");
                int snoozeMin = json.optInt("snoozeMinutes", 5);
                long nowMs = System.currentTimeMillis();
                long startedAtMs = frame.timestampMs > 0L ? frame.timestampMs : json.optLong("startedAtMs", nowMs);
                if (Math.abs(nowMs - startedAtMs) > 300_000L) return;

                boolean bypassSanctuary = "test_ring".equals(json.optString("action", ""));
                String occKey = json.optString("occurrenceKey", "");
                // Keyless relayed alerts cannot be deduped: only explicit test rings pass.
                if (!bypassSanctuary && occKey.isEmpty()) return;
                // The phone's own habit alarm is authoritative; a PC ring may come from a stale slot.
                if (!bypassSanctuary && ("habit".equals(kind) || occKey.startsWith("habit_") || !json.optString("habitId", "").isEmpty())
                        && PcScheduleGate.phoneOwnsHabits(service)) return;
                if (MainActivity.isInForeground && MainActivity.activeInstance != null && !MainActivity.activeInstance.isFinishing()) {
                    TestRing.expect(bypassSanctuary, occKey, title);
                    JSONObject detail = new JSONObject()
                            .put("title", title)
                            .put("body", body)
                            .put("kind", kind)
                            .put("privacyEmoji", json.optString("privacyEmoji", ""))
                            .put("sourceLabel", json.optString("sourceLabel", ""))
                            .put("occurrenceKey", occKey)
                            .put("soundFamily", json.optString("soundFamily", ""))
                            .put("muted", json.optBoolean("muted", false))
                            .put("bypassSanctuary", bypassSanctuary);
                    MainActivity.activeInstance.evaluateJavascriptInWebView(
                            "window.dispatchEvent(new CustomEvent('dayrhythm:cloud-alert-trigger', { detail: " + detail.toString() + " }));"
                    );
                } else {
                    ReminderAlarmReceiver.triggerRemoteAlarm(
                            service,
                            title,
                            body,
                            kind,
                            snoozeMin,
                            occKey,
                            json.optString("alertId", ""),
                            json.optString("soundFamily", ""),
                            json.optBoolean("muted", false), bypassSanctuary
                    );
                }
            } catch (Exception e) {
                Log.w(TAG, "spirc alarm frame failed", e);
            }
            return;
        }

        // State / entity frames: hand the raw bytes to the WebView's Spirc client (HLC + dedupe live there).
        if (frame.action == SpircWireCodec.ACTION_UPSERT || frame.action == SpircWireCodec.ACTION_DELETE_TOMBSTONE) {
            forwardSpircFrameToWebView(raw, uid, socketUrl);
        }
    }

    void onTextMessage(String text) {
        String trimmed = text.trim();
        if ("pong".equals(trimmed) || trimmed.contains("\"pong\"")) return;

        // Direct native execution of sub-second cross-device alarm triggers & dismissals
        boolean skipSyncBroadcast = false;
        try {
            JSONObject json = new JSONObject(text);
            String scope = json.optString("scope", "");
            JSONObject extra = json.optJSONObject("extra");
            JSONObject data = extra != null ? extra : json;
            boolean testRing = "test_ring".equals(json.optString("action", data.optString("action", "")));
            String textOcc = data.optString("occurrenceKey", "");
            String textKind = data.optString("kind", "general");
            if ("alarm_trigger".equals(scope) && textOcc.isEmpty() && !testRing) {
                skipSyncBroadcast = true; // keyless and not a test ring: drop
            } else if ("alarm_trigger".equals(scope) && !testRing
                    && ("habit".equals(textKind) || textOcc.startsWith("habit_") || !data.optString("habitId", "").isEmpty())
                    && PcScheduleGate.phoneOwnsHabits(service)) {
                skipSyncBroadcast = true; // phone owns its habit alarms
            } else if ("alarm_trigger".equals(scope)) {
                String title = data.optString("title", "");
                if (title.isEmpty()) title = "تنبيه إيقاع اليوم";
                ReminderAlarmReceiver.triggerRemoteAlarm(
                        service,
                        title,
                        data.optString("body", ""),
                        textKind,
                        data.optInt("snoozeMinutes", 5),
                        textOcc,
                        data.optString("alertId", ""),
                        data.optString("soundFamily", ""),
                        data.optBoolean("muted", false), testRing
                );
                skipSyncBroadcast = true;
            } else if ("alarm_dismiss".equals(scope)) {
                CloudSignalClient.applyRemoteDismiss(service,
                        data.optString("occurrenceKey", ""), data.optString("alertId", ""),
                        json.optString("action", ""), json.optLong("timestampMs", 0L));
            }
        } catch (Exception e) {
            Log.w(TAG, "ws text message not handled natively", e);
        }

        if (!skipSyncBroadcast) {
            Intent syncIntent = new Intent(DayRhythmSyncService.ACTION_WS_SYNC_MESSAGE);
            syncIntent.setPackage(service.getPackageName());
            syncIntent.putExtra(DayRhythmSyncService.EXTRA_WS_PAYLOAD, text);
            service.sendBroadcast(syncIntent);
        }
    }
}
