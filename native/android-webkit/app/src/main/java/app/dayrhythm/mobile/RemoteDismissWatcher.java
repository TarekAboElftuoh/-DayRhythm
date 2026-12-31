package app.dayrhythm.mobile;

import android.content.Context;
import android.util.Log;

import org.json.JSONObject;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.ScheduledFuture;
import java.util.concurrent.TimeUnit;

import okhttp3.Request;
import okhttp3.Response;

import static app.dayrhythm.mobile.CloudSignalClient.CLIENT_ID;
import static app.dayrhythm.mobile.FirestoreSignalTransport.*;

/** Fast remote-dismiss watcher that runs while an alert rings on the phone. */
final class RemoteDismissWatcher {
    private static final String TAG = "CloudSignalClient";
    private static final ScheduledExecutorService WATCH_EXEC = Executors.newSingleThreadScheduledExecutor();

    private static ScheduledFuture<?> watchFuture;

    private RemoteDismissWatcher() {
    }

    /** Alert started on the phone → stop it here as soon as another device dismisses it (about 1s, 5s later on). */
    static synchronized void watchForRemoteDismiss(Context context, long firedAtMs, AlertIdentity ringing) {
        final Context app = context.getApplicationContext();
        stopWatching();
        final long deadline = firedAtMs + 30 * 60_000L;
        final long startedAt = System.currentTimeMillis();
        final int[] tick = {0};
        watchFuture = WATCH_EXEC.scheduleWithFixedDelay(() -> {
            try {
                if (System.currentTimeMillis() > deadline) {
                    stopWatching();
                    return;
                }
                if (!pollDue(System.currentTimeMillis() - startedAt, tick[0]++)) return;
                JSONObject auth = FirebaseRestAuth.readAuth(app);
                if (auth == null) {
                    return;
                }
                String token = FirebaseRestAuth.getIdToken(app, auth);
                long now = System.currentTimeMillis();

                // 1. Fast-path check users/{uid}/sync/live (<100ms dismissal) — Spotify Connect Session
                Request reqLive = getRequest(auth, token, "/sync/live");
                try (Response res = HTTP.newCall(reqLive).execute()) {
                    if (res.isSuccessful() && res.body() != null) {
                        JSONObject doc = new JSONObject(res.body().string());
                        JSONObject docFields = doc.optJSONObject("fields");
                        if (docFields != null) {
                            String status = getFirestoreString(docFields, "status", "");
                            String type = getFirestoreString(docFields, "type", "");
                            String opId = getFirestoreString(docFields, "opId", getFirestoreString(docFields, "sessionId", ""));
                            String client = getFirestoreString(docFields, "clientId", "");
                            String dismissedBy = getFirestoreString(docFields, "dismissedByDeviceId", getFirestoreString(docFields, "dismissedBy", client));
                            long ts = getFirestoreLong(docFields, "dismissedAtMs", getFirestoreLong(docFields, "timestampMs", 0L));

                            boolean isDismissed = "dismissed".equals(status) || "alarm_dismiss".equals(type);
                            boolean isFromRemote = !CLIENT_ID.equals(dismissedBy);
                            String effectiveOp = !opId.isEmpty() ? opId : ("live_" + ts + "_" + dismissedBy);

                            if (isDismissed && isFromRemote && !effectiveOp.equals(RemoteSignalPoller.lastHandledDismissOpId)) {
                                String key = signalString(docFields, "occurrenceKey");
                                String alertId = signalString(docFields, "alertId");
                                String action = getFirestoreString(docFields, "action", "");
                                if ((ts == 0L || Math.abs(now - ts) <= 300_000L)
                                        && ringing.matches(key, alertId, action, ts, firedAtMs)) {
                                    RemoteSignalPoller.lastHandledDismissOpId = effectiveOp;
                                    Log.d(TAG, "Remote dismiss (live) matches the ringing alert");
                                    stopWatching();
                                    CloudSignalClient.applyRemoteDismiss(app, key, alertId, action, ts);
                                    return;
                                }
                            }
                        }
                    }
                } catch (Throwable t) {
                    Log.w(TAG, "watchForRemoteDismiss live poll failed: " + describe(t));
                }

                // 2. Secondary check users/{uid}?mask.fieldPaths=syncSignal
                Request req = getRequest(auth, token, "?mask.fieldPaths=syncSignal");
                try (Response res = HTTP.newCall(req).execute()) {
                    if (res.isSuccessful() && res.body() != null) {
                        JSONObject sf = syncSignalFields(new JSONObject(res.body().string()));
                        if (sf != null) {
                            String scope = getFirestoreString(sf, "scope", "");
                            String opId = getFirestoreString(sf, "opId", "");
                            String client = getFirestoreString(sf, "clientId", "");
                            long ts = getFirestoreLong(sf, "timestampMs", 0L);
                            String effectiveOp = !opId.isEmpty() ? opId : ("sig_" + ts + "_" + client);
                            if ("alarm_dismiss".equals(scope) && !CLIENT_ID.equals(client) && !effectiveOp.equals(RemoteSignalPoller.lastHandledDismissOpId)) {
                                String key = signalString(sf, "occurrenceKey");
                                String alertId = signalString(sf, "alertId");
                                String action = getFirestoreString(sf, "action", "");
                                if ((ts == 0L || Math.abs(now - ts) <= 300_000L)
                                        && ringing.matches(key, alertId, action, ts, firedAtMs)) {
                                    RemoteSignalPoller.lastHandledDismissOpId = effectiveOp;
                                    Log.d(TAG, "Remote dismiss (syncSignal) matches the ringing alert");
                                    stopWatching();
                                    CloudSignalClient.applyRemoteDismiss(app, key, alertId, action, ts);
                                }
                            }
                        }
                    }
                } catch (Throwable t) {
                    Log.w(TAG, "watchForRemoteDismiss syncSignal poll failed: " + describe(t));
                }
            } catch (Throwable t) {
                Log.e(TAG, "watchForRemoteDismiss error: " + describe(t));
            }
        }, 50, 1_000, TimeUnit.MILLISECONDS);
    }

    /** Every second for the first 30 s of an alert, then every fifth. */
    static boolean pollDue(long elapsedMs, int tick) {
        return elapsedMs < 30_000L || tick % 5 == 0;
    }

    static synchronized void stopWatching() {
        if (watchFuture != null) {
            watchFuture.cancel(false);
            watchFuture = null;
        }
    }
}
