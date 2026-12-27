package app.dayrhythm.mobile;

import android.content.Intent;
import android.util.Log;

import org.json.JSONObject;

/** Fans one battery reading out to Firestore, the Spirc socket and the local WebView. */
final class ChargeTelemetryBroadcaster {
    private static final String TAG = DayRhythmSyncService.TAG;

    private ChargeTelemetryBroadcaster() {
    }

    static void broadcast(DayRhythmSyncService service, int level, boolean charging, int etaMinutes, int limit) {
        try {
            JSONObject packet = new JSONObject();
            packet.put("type", "battery");
            packet.put("levelPct", level);
            packet.put("charging", charging);
            packet.put("currentMa", BatteryTelemetry.readCurrentMa(service, charging));
            packet.put("chargeLimitPct", limit);
            packet.put("chargeTimeRemainingMin", etaMinutes);
            packet.put("deviceLabel", "OnePlus 12R");
            packet.put("updatedAtMs", System.currentTimeMillis());

            // Publish to Firestore REST so PC gets live telemetry even with app closed & screen off
            CloudSignalClient.publishBatteryTelemetry(service, level, charging, etaMinutes, limit);

            // Push low-latency binary Spirc frame if WebSocket is connected
            service.outbound.sendBatteryTelemetry(packet);

            // Broadcast internal intent for local web view
            Intent syncIntent = new Intent(DayRhythmSyncService.ACTION_WS_SYNC_MESSAGE);
            syncIntent.setPackage(service.getPackageName());
            syncIntent.putExtra(DayRhythmSyncService.EXTRA_WS_PAYLOAD, packet.toString());
            service.sendBroadcast(syncIntent);
        } catch (Exception e) {
            Log.w(TAG, "battery telemetry broadcast failed", e);
        }
    }
}
