package app.dayrhythm.mobile;

import android.util.Log;

import org.json.JSONObject;

import java.nio.charset.StandardCharsets;

import okhttp3.WebSocket;
import okio.ByteString;

/** Outbound binary Spirc frames and the Lamport sequence they share with inbound frames. */
final class SpircOutboundFrames {
    private static final String TAG = DayRhythmSyncService.TAG;

    private final DayRhythmSyncService service;
    private long spircLamportSeq = 0L;

    SpircOutboundFrames(DayRhythmSyncService service) {
        this.service = service;
    }

    private synchronized long nextLamportSeq(long nowMs) {
        spircLamportSeq = Math.max(spircLamportSeq + 1L, nowMs);
        return spircLamportSeq;
    }

    void observeLamportSeq(long remoteSeq) {
        if (remoteSeq > spircLamportSeq) {
            spircLamportSeq = remoteSeq;
        }
    }

    void sendDismiss(String action, String alertId, String occurrenceKey, String hydrationDateKey, String waterOpId) {
        WebSocket ws = service.spirc.activeWebSocket;
        if (ws == null) return;
        try {
            long now = System.currentTimeMillis();
            long seq = nextLamportSeq(now);
            String opId = "mob_dism_" + Long.toString(now, 36);
            JSONObject body = new JSONObject();
            body.put("action", (action != null && !action.isEmpty()) ? action : "native_dismiss");
            body.put("alertId", (alertId != null && !alertId.isEmpty()) ? alertId : "all");
            if (occurrenceKey != null && !occurrenceKey.isEmpty()) body.put("occurrenceKey", occurrenceKey);
            body.put("clientId", CloudSignalClient.CLIENT_ID);
            body.put("dismissedBy", CloudSignalClient.CLIENT_ID);
            body.put("timestampMs", now);
            if (waterOpId != null && !waterOpId.isEmpty()) body.put("waterOpId", waterOpId);
            if (hydrationDateKey != null && !hydrationDateKey.isEmpty()) body.put("hydrationDateKey", hydrationDateKey);
            byte[] frameBytes = SpircWireCodec.encodeFrame(
                    SpircWireCodec.ACTION_DISMISS_ALARM,
                    SpircWireCodec.ENTITY_ALARM,
                    "alarm_dismiss",
                    CloudSignalClient.CLIENT_ID,
                    opId,
                    seq,
                    now,
                    false,
                    body.toString().getBytes(StandardCharsets.UTF_8)
            );
            ws.send(ByteString.of(frameBytes));
        } catch (Exception e) {
            Log.w(TAG, "spirc dismiss send failed", e);
        }
    }

    void sendTrigger(String title, String bodyText, String kind, int snoozeMinutes, long startedAtMs,
                     String privacyEmoji, String sourceLabel, String occurrenceKey,
                     String soundFamily, boolean muted) {
        WebSocket ws = service.spirc.activeWebSocket;
        if (ws == null) return;
        try {
            long now = startedAtMs > 0L ? startedAtMs : System.currentTimeMillis();
            long seq = nextLamportSeq(now);
            String opId = "mob_trig_" + Long.toString(now, 36);
            JSONObject payload = new JSONObject();
            payload.put("scope", "alarm_trigger");
            payload.put("action", "trigger");
            payload.put("title", title != null ? title : "تنبيه إيقاع اليوم");
            payload.put("body", bodyText != null ? bodyText : "");
            payload.put("kind", kind != null ? kind : "general");
            payload.put("snoozeMinutes", snoozeMinutes);
            if (privacyEmoji != null && !privacyEmoji.isEmpty()) payload.put("privacyEmoji", privacyEmoji);
            if (sourceLabel != null && !sourceLabel.isEmpty()) payload.put("sourceLabel", sourceLabel);
            if (occurrenceKey != null && !occurrenceKey.isEmpty()) payload.put("occurrenceKey", occurrenceKey);
            if (soundFamily != null && !soundFamily.isEmpty()) payload.put("soundFamily", soundFamily);
            if (muted) payload.put("muted", true);
            payload.put("startedAtMs", now);
            payload.put("clientId", CloudSignalClient.CLIENT_ID);
            byte[] frameBytes = SpircWireCodec.encodeFrame(
                    SpircWireCodec.ACTION_UPSERT,
                    SpircWireCodec.ENTITY_ALARM,
                    "alarm_trigger",
                    CloudSignalClient.CLIENT_ID,
                    opId,
                    seq,
                    now,
                    false,
                    payload.toString().getBytes(StandardCharsets.UTF_8)
            );
            ws.send(ByteString.of(frameBytes));
        } catch (Exception e) {
            Log.w(TAG, "spirc trigger send failed", e);
        }
    }

    /** Low-latency battery frame; no-op when the WebSocket is not connected. */
    void sendBatteryTelemetry(JSONObject packet) {
        WebSocket ws = service.spirc.activeWebSocket;
        if (ws == null) return;
        try {
            long now = System.currentTimeMillis();
            byte[] batFrame = SpircWireCodec.encodeFrame(
                    SpircWireCodec.ACTION_BATTERY_TELEMETRY,
                    SpircWireCodec.ENTITY_STATE_V3,
                    "phone_battery",
                    CloudSignalClient.CLIENT_ID,
                    "bat_" + Long.toString(now, 36),
                    nextLamportSeq(now),
                    now,
                    false,
                    packet.toString().getBytes(StandardCharsets.UTF_8)
            );
            ws.send(ByteString.of(batFrame));
        } catch (Exception e) {
            Log.w(TAG, "spirc battery send failed", e);
        }
    }
}
