package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;
import android.net.Uri;
import android.util.Log;

import androidx.annotation.NonNull;
import java.util.Random;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import okio.ByteString;

/** Background Spirc WebSocket: connection, heartbeat watchdog and exponential-backoff reconnect. */
final class SpircSyncClient {
    private static final String TAG = DayRhythmSyncService.TAG;
    private static final String DEFAULT_SPIRC_BROKER_WSS = "wss://dayrhythm-spirc-broker.tarek13us.workers.dev";
    private static final String KEY_SPIRC_AUTH_TOKEN = "spirc_auth_token";
    private static final long BASE_BACKOFF_MS = 1500L;
    private static final long MAX_BACKOFF_MS = 45000L;
    private static final long PING_INTERVAL_MS = 20000L;
    private static final long PONG_TIMEOUT_MS = 10000L;

    private final DayRhythmSyncService service;
    private final SpircFrameDispatcher dispatcher;
    private final Random jitterRandom = new Random();

    private OkHttpClient wsClient;
    volatile WebSocket activeWebSocket;
    private volatile String connectedWsUrl = "";
    private int backoffAttempt = 0;

    private final Runnable wsReconnectRunnable = this::connect;

    private final Runnable pongWatchdogRunnable;
    private final Runnable heartbeatPingRunnable = new Runnable() {
        @Override
        public void run() {
            if (service.isDestroyed) return;
            WebSocket ws = activeWebSocket;
            if (ws == null) return;
            boolean sent = false;
            try {
                sent = ws.send("ping");
            } catch (Exception e) {
                Log.w(TAG, "ws ping failed", e);
            }
            if (!sent) {
                teardown("ping_send_failed");
                scheduleReconnect();
                return;
            }
            service.handler.removeCallbacks(pongWatchdogRunnable);
            service.handler.postDelayed(pongWatchdogRunnable, PONG_TIMEOUT_MS);
            service.handler.postDelayed(this, PING_INTERVAL_MS);
        }
    };

    SpircSyncClient(DayRhythmSyncService service) {
        this.service = service;
        this.dispatcher = new SpircFrameDispatcher(service);
        this.pongWatchdogRunnable = () -> {
            if (service.isDestroyed) return;
            teardown("pong_timeout");
            service.state.syncSubtitle = "استعادة الاتصال التلقائي...";
            service.notifications.refresh();
            scheduleReconnect();
        };
    }

    void initClient() {
        wsClient = new OkHttpClient.Builder()
                .pingInterval(25, TimeUnit.SECONDS)
                .connectTimeout(10, TimeUnit.SECONDS)
                .readTimeout(0, TimeUnit.MILLISECONDS)
                .retryOnConnectionFailure(true)
                .build();
    }

    void reconnectIfStale() {
        String targetUrl = resolveSyncWsUrl();
        if (activeWebSocket == null || !targetUrl.equals(connectedWsUrl)) {
            connect();
        }
    }

    /** Network came back: drop the pending backoff and connect right away. */
    void reconnectNow() {
        backoffAttempt = 0;
        service.handler.removeCallbacks(wsReconnectRunnable);
        connect();
    }

    void clearTimers() {
        service.handler.removeCallbacks(wsReconnectRunnable);
        service.handler.removeCallbacks(heartbeatPingRunnable);
        service.handler.removeCallbacks(pongWatchdogRunnable);
    }

    void teardown(String reason) {
        service.handler.removeCallbacks(heartbeatPingRunnable);
        service.handler.removeCallbacks(pongWatchdogRunnable);
        connectedWsUrl = "";
        WebSocket ws = activeWebSocket;
        activeWebSocket = null;
        if (ws != null) {
            try { ws.close(4000, reason); } catch (Exception e) { Log.w(TAG, "ws close failed: " + reason, e); }
            try { ws.cancel(); } catch (Exception e) { Log.w(TAG, "ws cancel failed: " + reason, e); }
        }
    }

    private long computeExponentialBackoffWithJitter() {
        int shift = Math.min(Math.max(0, backoffAttempt), 6);
        long exp = Math.min(MAX_BACKOFF_MS, BASE_BACKOFF_MS * (1L << shift));
        int maxJitter = (int) Math.min(2000L, Math.round(exp * 0.3));
        long jitter = maxJitter > 0 ? jitterRandom.nextInt(maxJitter) : 0L;
        return Math.min(MAX_BACKOFF_MS, exp + jitter);
    }

    private String resolveSyncWsUrl() {
        SharedPreferences prefs = service.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE);
        String saved = prefs.getString(MainActivity.KEY_REMOTE_WS_URL, BuildConfig.REMOTE_WS_URL);
        String uid = CloudSignalClient.getSavedUid(service);
        String base = saved != null ? saved.trim() : "";
        if (base.isEmpty() || (!base.startsWith("ws://") && !base.startsWith("wss://"))) {
            if (uid != null && !uid.isEmpty()) {
                return DEFAULT_SPIRC_BROKER_WSS + "/ws?uid=" + Uri.encode(uid);
            }
            return "";
        }
        if (uid != null && !uid.isEmpty() && !base.contains("uid=")) {
            return base + (base.contains("?") ? "&" : "?") + "uid=" + Uri.encode(uid);
        }
        return base;
    }

    void connect() {
        if (service.isDestroyed || wsClient == null) return;
        String wsUrl = resolveSyncWsUrl();
        if (wsUrl.isEmpty() || (!wsUrl.startsWith("ws://") && !wsUrl.startsWith("wss://"))) {
            service.state.syncSubtitle = "المزامنة غير مفعّلة · سجّل الدخول";
            service.notifications.refresh();
            return;
        }

        clearTimers();
        teardown("replace_stale_socket");
        connectedWsUrl = wsUrl;
        String uid = Uri.parse(wsUrl).getQueryParameter("uid");
        SharedPreferences prefs = service.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE);
        String authToken = prefs.getString(KEY_SPIRC_AUTH_TOKEN, "");
        Uri parsedUri = Uri.parse(wsUrl);
        String queryToken = parsedUri.getQueryParameter("token");
        if (queryToken != null && !queryToken.trim().isEmpty()) {
            if (authToken == null || authToken.trim().isEmpty()) authToken = queryToken.trim();
            Uri.Builder stripped = parsedUri.buildUpon().clearQuery();
            for (String key : parsedUri.getQueryParameterNames()) {
                if (!"token".equals(key)) stripped.appendQueryParameter(key, parsedUri.getQueryParameter(key));
            }
            wsUrl = stripped.build().toString();
        }
        final String finalWsUrl = wsUrl;
        Request.Builder reqBuilder = new Request.Builder().url(finalWsUrl);
        if (authToken != null && !authToken.trim().isEmpty()) {
            reqBuilder.header("Authorization", "Bearer " + authToken.trim());
        }
        Request request = reqBuilder.build();
        WebSocket ws = wsClient.newWebSocket(request, new WebSocketListener() {
            @Override
            public void onOpen(@NonNull WebSocket webSocket, @NonNull Response response) {
                service.handler.post(() -> {
                    if (service.isDestroyed || activeWebSocket != webSocket) return;
                    boolean recoveredFromDrop = backoffAttempt > 0;
                    backoffAttempt = 0;
                    service.state.syncSubtitle = "متصل لحظياً مع الكمبيوتر";
                    service.notifications.refresh();
                    service.handler.removeCallbacks(heartbeatPingRunnable);
                    service.handler.postDelayed(heartbeatPingRunnable, PING_INTERVAL_MS);
                    if (recoveredFromDrop) service.network.broadcastNetworkRecovered();
                    service.battery.rebroadcastLastTelemetry();
                });
            }

            @Override
            public void onMessage(@NonNull WebSocket webSocket, @NonNull ByteString bytes) {
                byte[] raw = bytes.toByteArray();
                SpircWireCodec.SpircFrame frame = SpircWireCodec.decodeFrame(raw);
                final String effectiveWsUrl = finalWsUrl;
                service.handler.post(() -> {
                    if (service.isDestroyed || activeWebSocket != webSocket) return;
                    service.handler.removeCallbacks(pongWatchdogRunnable);
                    dispatcher.onBinaryFrame(frame, raw, uid, effectiveWsUrl);
                });
            }

            @Override
            public void onMessage(@NonNull WebSocket webSocket, @NonNull String text) {
                service.handler.post(() -> {
                    if (service.isDestroyed || activeWebSocket != webSocket) return;
                    service.handler.removeCallbacks(pongWatchdogRunnable);
                    dispatcher.onTextMessage(text);
                });
            }

            @Override
            public void onClosed(@NonNull WebSocket webSocket, int code, @NonNull String reason) {
                service.handler.post(() -> {
                    if (service.isDestroyed || activeWebSocket != webSocket) return;
                    teardown("closed_by_remote");
                    scheduleReconnect();
                });
            }

            @Override
            public void onFailure(@NonNull WebSocket webSocket, @NonNull Throwable t, Response response) {
                service.handler.post(() -> {
                    if (service.isDestroyed || activeWebSocket != webSocket) return;
                    teardown("socket_failure");
                    service.state.syncSubtitle = "استعادة الاتصال تلقائياً...";
                    service.notifications.refresh();
                    scheduleReconnect();
                });
            }
        });
        activeWebSocket = ws;
    }

    private void scheduleReconnect() {
        if (service.isDestroyed) return;
        service.handler.removeCallbacks(wsReconnectRunnable);
        long delayMs = computeExponentialBackoffWithJitter();
        backoffAttempt = Math.min(backoffAttempt + 1, 6);
        service.handler.postDelayed(wsReconnectRunnable, delayMs);
    }
}
