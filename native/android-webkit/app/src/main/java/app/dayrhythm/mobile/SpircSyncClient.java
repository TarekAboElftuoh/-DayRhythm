package app.dayrhythm.mobile;

import android.net.Uri;
import android.util.Log;

import androidx.annotation.NonNull;
import java.io.IOException;
import java.util.Random;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.WebSocket;
import okhttp3.WebSocketListener;
import okio.ByteString;

/**
 * Background Spirc WebSocket: Firebase-token connect and exponential-backoff reconnect. OkHttp's protocol ping is
 * the only heartbeat: a missing pong ends in onFailure.
 */
final class SpircSyncClient {
    private static final String TAG = DayRhythmSyncService.TAG;
    private static final long BASE_BACKOFF_MS = 1500L;
    private static final long MAX_BACKOFF_MS = 45000L;
    private static final long PING_INTERVAL_SECONDS = 30L;

    private final DayRhythmSyncService service;
    private final SpircFrameDispatcher dispatcher;
    private final SpircAuthGate authGate = new SpircAuthGate();
    private final Random jitterRandom = new Random();

    private OkHttpClient wsClient;
    volatile WebSocket activeWebSocket;
    private volatile String connectedWsUrl = "";
    private int backoffAttempt = 0;
    /** Bumped by every teardown, so a token that arrives late cannot open an outdated socket. */
    private int connectAttempt = 0;

    private final Runnable wsReconnectRunnable = this::connect;

    SpircSyncClient(DayRhythmSyncService service) {
        this.service = service;
        this.dispatcher = new SpircFrameDispatcher(service);
    }

    void initClient() {
        wsClient = new OkHttpClient.Builder()
                .pingInterval(PING_INTERVAL_SECONDS, TimeUnit.SECONDS)
                .connectTimeout(10, TimeUnit.SECONDS)
                .readTimeout(0, TimeUnit.MILLISECONDS)
                .retryOnConnectionFailure(true)
                .build();
    }

    void reconnectIfStale() {
        String targetUrl = SpircEndpoint.resolve(service);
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

    /** The broker refused our token earlier: connect only if a different one is available by now. */
    void retryAfterAuthStop() {
        if (authGate.isStopped() && activeWebSocket == null) connect();
    }

    void clearTimers() {
        service.handler.removeCallbacks(wsReconnectRunnable);
    }

    void teardown(String reason) {
        connectAttempt++;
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

    void connect() {
        if (service.isDestroyed || wsClient == null) return;
        String wsUrl = SpircEndpoint.resolve(service);
        clearTimers();
        teardown("replace_stale_socket");
        if (wsUrl.isEmpty()) {
            authGate.open();
            service.state.syncSubtitle = "المزامنة غير مفعّلة · سجّل الدخول";
            service.notifications.refresh();
            return;
        }

        if (!SpircEndpoint.isOwnBroker(wsUrl)) {
            openSocket(wsUrl, SpircEndpoint.withoutToken(wsUrl), Uri.parse(wsUrl).getQueryParameter("token"));
            return;
        }

        final int attempt = connectAttempt;
        CloudSignalClient.EXEC.execute(() -> {
            String token = null;
            boolean networkError = false;
            try {
                token = SpircEndpoint.freshIdToken(service);
            } catch (IOException e) {
                networkError = true;
            } catch (Exception e) {
                Log.w(TAG, "no Firebase token for spirc: " + e.getMessage());
            }
            final String idToken = token;
            final boolean retryLater = networkError;
            service.handler.post(() -> {
                if (service.isDestroyed || attempt != connectAttempt) return;
                if (retryLater) {
                    scheduleReconnect();
                } else if (idToken == null) {
                    authGate.refuse(wsUrl, null);
                } else {
                    openSocket(wsUrl, wsUrl, idToken);
                }
            });
        });
    }

    /** `sourceUrl` is the configured address (for the staleness check), `wsUrl` the one to dial. */
    private void openSocket(String sourceUrl, String wsUrl, String token) {
        if (!authGate.allows(wsUrl, token)) return;
        connectedWsUrl = sourceUrl;
        String uid = Uri.parse(wsUrl).getQueryParameter("uid");
        Request.Builder reqBuilder = new Request.Builder().url(wsUrl);
        if (token != null && !token.trim().isEmpty()) reqBuilder.header("Authorization", "Bearer " + token.trim());
        Request request = reqBuilder.build();
        WebSocket ws = wsClient.newWebSocket(request, new WebSocketListener() {
            @Override
            public void onOpen(@NonNull WebSocket webSocket, @NonNull Response response) {
                service.handler.post(() -> {
                    if (service.isDestroyed || activeWebSocket != webSocket) return;
                    boolean recoveredFromDrop = backoffAttempt > 0;
                    backoffAttempt = 0;
                    authGate.open();
                    service.state.syncSubtitle = "متصل لحظياً مع الكمبيوتر";
                    service.notifications.refresh();
                    if (recoveredFromDrop) service.network.broadcastNetworkRecovered();
                    service.battery.rebroadcastLastTelemetry();
                });
            }

            @Override
            public void onMessage(@NonNull WebSocket webSocket, @NonNull ByteString bytes) {
                byte[] raw = bytes.toByteArray();
                SpircWireCodec.SpircFrame frame = SpircWireCodec.decodeFrame(raw);
                service.handler.post(() -> {
                    if (service.isDestroyed || activeWebSocket != webSocket) return;
                    dispatcher.onBinaryFrame(frame, raw, uid, wsUrl);
                });
            }

            @Override
            public void onMessage(@NonNull WebSocket webSocket, @NonNull String text) {
                service.handler.post(() -> {
                    if (service.isDestroyed || activeWebSocket != webSocket) return;
                    dispatcher.onTextMessage(text);
                });
            }

            @Override
            public void onClosing(@NonNull WebSocket webSocket, int code, @NonNull String reason) {
                webSocket.close(1000, null); // answer the server's close so onClosed reconnects at once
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
                final boolean authFailure = response != null && SpircAuthGate.isAuthFailure(response.code());
                service.handler.post(() -> {
                    if (service.isDestroyed || activeWebSocket != webSocket) return;
                    teardown("socket_failure");
                    if (authFailure) {
                        // Waiting does not fix a refused token. Firestore polling keeps the signals coming.
                        authGate.refuse(wsUrl, token);
                        service.state.syncSubtitle = "المزامنة عبر السحابة";
                        service.notifications.refresh();
                        return;
                    }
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
