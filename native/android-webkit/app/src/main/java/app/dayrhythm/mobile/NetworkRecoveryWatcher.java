package app.dayrhythm.mobile;

import android.content.Context;
import android.content.Intent;
import android.net.ConnectivityManager;
import android.net.Network;
import android.os.PowerManager;
import android.util.Log;

import androidx.annotation.NonNull;

/** Network loss/recovery handling plus the Firestore REST fallback poll used while offline from WS. */
final class NetworkRecoveryWatcher {
    private static final String TAG = DayRhythmSyncService.TAG;

    private final DayRhythmSyncService service;
    private ConnectivityManager connectivityManager;
    private ConnectivityManager.NetworkCallback networkCallback;
    private boolean hadNetworkLoss = false;

    final Runnable cloudSignalPollRunnable = new Runnable() {
        @Override
        public void run() {
            if (service.isDestroyed) return;
            boolean hasWs = service.spirc.activeWebSocket != null;
            boolean screenOn = true;
            try {
                PowerManager pm = (PowerManager) service.getSystemService(Context.POWER_SERVICE);
                if (pm != null) screenOn = pm.isInteractive();
            } catch (Exception e) {
                Log.w(TAG, "isInteractive check failed", e);
            }

            // When WebSocket push is active, avoid spamming Firestore REST (safety poll every 5m only).
            // When offline from WS, poll every 30s with screen on or 120s with screen off.
            if (!hasWs) {
                try {
                    CloudSignalClient.pollRemoteSignals(service);
                } catch (Exception e) {
                    Log.w(TAG, "cloud signal poll failed", e);
                }
            }
            long nextDelay = hasWs ? 300_000L : (screenOn ? 30_000L : 120_000L);
            service.handler.postDelayed(this, nextDelay);
        }
    };

    NetworkRecoveryWatcher(DayRhythmSyncService service) {
        this.service = service;
    }

    void register() {
        try {
            connectivityManager = (ConnectivityManager) service.getSystemService(Context.CONNECTIVITY_SERVICE);
            if (connectivityManager == null) return;

            networkCallback = new ConnectivityManager.NetworkCallback() {
                @Override
                public void onAvailable(@NonNull Network network) {
                    if (service.isDestroyed) return;
                    service.handler.post(() -> {
                        if (service.isDestroyed) return;
                        boolean shouldBroadcastRecovery = hadNetworkLoss || service.spirc.activeWebSocket == null;
                        hadNetworkLoss = false;
                        service.spirc.reconnectNow();
                        service.handler.removeCallbacks(cloudSignalPollRunnable);
                        service.handler.post(cloudSignalPollRunnable);
                        if (shouldBroadcastRecovery) {
                            broadcastNetworkRecovered();
                        }
                    });
                }

                @Override
                public void onLost(@NonNull Network network) {
                    if (service.isDestroyed) return;
                    service.handler.post(() -> {
                        if (service.isDestroyed) return;
                        hadNetworkLoss = true;
                        service.spirc.teardown("network_lost");
                        service.state.syncSubtitle = "بانتظار عودة الشبكة...";
                        service.notifications.refresh();
                    });
                }
            };
            connectivityManager.registerDefaultNetworkCallback(networkCallback);
        } catch (Exception e) {
            Log.w(TAG, "register network callback failed", e);
        }
    }

    void unregister() {
        if (connectivityManager != null && networkCallback != null) {
            try {
                connectivityManager.unregisterNetworkCallback(networkCallback);
            } catch (Exception e) {
                Log.w(TAG, "unregister network callback failed", e);
            }
            networkCallback = null;
        }
    }

    void broadcastNetworkRecovered() {
        try {
            Intent intent = new Intent(DayRhythmSyncService.ACTION_NETWORK_RECOVERED);
            intent.setPackage(service.getPackageName());
            service.sendBroadcast(intent);
        } catch (Exception e) {
            Log.w(TAG, "network recovered broadcast failed", e);
        }
    }
}
