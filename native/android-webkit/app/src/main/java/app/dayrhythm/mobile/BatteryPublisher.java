package app.dayrhythm.mobile;

import android.content.Context;
import android.util.Log;

import org.json.JSONArray;
import org.json.JSONObject;

import okhttp3.Response;

import static app.dayrhythm.mobile.FirestoreSignalTransport.*;

/** The phone's battery level on users/{uid}.phoneBattery, for the PC capsule. */
final class BatteryPublisher {
    private static final String TAG = "CloudSignalClient";

    private static volatile String lastSentBatteryKey = null;
    private static volatile long lastBatteryCommitMs = 0L;
    private static volatile String pendingKey = null;

    private BatteryPublisher() {
    }

    /**
     * Publishes mobile battery telemetry to Firestore users/{uid}.phoneBattery via REST commit.
     * Keeps PC capsule and dashboard in sync live even when the phone app is closed and screen off.
     */
    static void publish(Context context, int level, boolean charging, int etaMinutes, int limit) {
        final Context app = context.getApplicationContext();
        final long now = System.currentTimeMillis();
        final String dedupeKey = level + ":" + (charging ? "1" : "0") + ":" + limit + ":" + (etaMinutes > 0 ? etaMinutes : 0);
        if (dedupeKey.equals(lastSentBatteryKey) && now - lastBatteryCommitMs < 180_000L) {
            return;
        }
        // Marked as sent only after the write succeeds; until then just hold back a second copy.
        if (dedupeKey.equals(pendingKey)) return;
        pendingKey = dedupeKey;

        CloudSignalClient.EXEC.execute(() -> {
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
            } finally {
                pendingKey = null;
            }
        });
    }
}
