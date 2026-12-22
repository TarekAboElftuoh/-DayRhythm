package app.dayrhythm.mobile;

import android.content.Context;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebView;

import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.WorkManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.lang.ref.WeakReference;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

final class AiPackController {
    private static final String SERIAL_QUEUE_NAME = "dayrhythm_ai_pack_queue";
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static final ExecutorService IO_EXEC = Executors.newSingleThreadExecutor();
    private static final Map<String, String> LIVE_STATES = new ConcurrentHashMap<>();
    private static final Set<String> PAUSED_OR_DELETED = ConcurrentHashMap.newKeySet();

    private static volatile WeakReference<WebView> webViewRef = new WeakReference<>(null);

    private AiPackController() {}

    static void attachWebView(WebView webView) {
        webViewRef = new WeakReference<>(webView);
    }

    static boolean isExplicitlyPausedOrDeleted(String packId) {
        return packId != null && PAUSED_OR_DELETED.contains(packId);
    }

    static JSONArray getAllPackStatuses(Context context) {
        AiPackManifest manifest = AiPackManifest.load(context);
        JSONArray out = new JSONArray();
        for (AiPackManifest.Pack pack : manifest.visiblePacks()) {
            out.put(currentStatusJson(context, pack));
        }
        return out;
    }

    static void handleStatus(Context context, String packId) {
        AiPackManifest.Pack pack = AiPackManifest.load(context).find(packId);
        if (pack == null) return;
        dispatchEvent(currentStatusJson(context, pack));
    }

    static void handleDownload(Context context, String packId, boolean allowMetered) {
        AiPackManifest manifest = AiPackManifest.load(context);
        AiPackManifest.Pack pack = manifest.find(packId);
        if (pack == null || !pack.isDownloadable()) return;

        PAUSED_OR_DELETED.remove(packId);
        if (AiPackStore.isReady(context, pack)) {
            emitProgress(context, pack, "ready",
                    pack.totalBytes(), pack.totalBytes(), AiPackStore.installedBytes(context, pack), null);
            return;
        }

        long total = pack.totalBytes();
        long done = AiPackStore.bytesDone(context, pack);
        if (!AiPackStore.hasEnoughSpace(context, Math.max(0L, total - done))) {
            emitProgress(context, pack, "error", done, total, 0L, "no_space");
            return;
        }

        List<AiPackManifest.Pack> deps = manifest.requiredForAndroid(pack);
        for (AiPackManifest.Pack dep : deps) {
            if (dep.isDownloadable() && !AiPackStore.isReady(context, dep)) {
                enqueueWork(context, dep.packId, allowMetered);
            }
        }
        emitProgress(context, pack, "queued", done, total, 0L, null);
        enqueueWork(context, pack.packId, allowMetered);
    }

    static void handlePause(Context context, String packId) {
        AiPackManifest.Pack pack = AiPackManifest.load(context).find(packId);
        if (pack == null) return;
        PAUSED_OR_DELETED.add(packId);
        WorkManager.getInstance(context).cancelAllWorkByTag(tagFor(packId));
        long done = AiPackStore.bytesDone(context, pack);
        emitProgress(context, pack, "paused", done, pack.totalBytes(), 0L, null);
    }

    static void handleResume(Context context, String packId, boolean allowMetered) {
        handleDownload(context, packId, allowMetered);
    }

    static void handleVerify(Context context, String packId) {
        AiPackManifest.Pack pack = AiPackManifest.load(context).find(packId);
        if (pack == null || !pack.isDownloadable()) return;
        Context appCtx = context.getApplicationContext();
        long total = pack.totalBytes();
        emitProgress(appCtx, pack, "verifying", AiPackStore.bytesDone(appCtx, pack), total, 0L, null);
        IO_EXEC.execute(() -> {
            if (AiPackStore.verifyPack(appCtx, pack)) {
                try {
                    if (!AiPackStore.readyFile(appCtx, pack).isFile()) {
                        AiPackStore.writeReadyMarker(appCtx, pack);
                    }
                } catch (Exception ignored) {
                    // Existing verified files remain intact.
                }
                emitProgress(appCtx, pack, "ready", total, total, AiPackStore.installedBytes(appCtx, pack), null);
            } else {
                emitProgress(appCtx, pack, "corrupt", AiPackStore.bytesDone(appCtx, pack), total, 0L, "hash_mismatch");
            }
        });
    }

    static void handleDelete(Context context, String packId) {
        AiPackManifest.Pack pack = AiPackManifest.load(context).find(packId);
        if (pack == null) return;
        Context appCtx = context.getApplicationContext();
        PAUSED_OR_DELETED.add(packId);
        WorkManager.getInstance(appCtx).cancelAllWorkByTag(tagFor(packId));
        Runnable delete = () -> {
            AiPackStore.deletePack(appCtx, packId);
            LIVE_STATES.remove(packId);
            emitProgress(appCtx, pack, "absent", 0L, pack.totalBytes(), 0L, null);
        };
        switch (packId) {
            case LocalEmbedEngine.PACK_ID -> LocalEmbedEngine.beforeDelete(delete);
            case LocalLlmEngine.PACK_ID -> LocalLlmEngine.beforeDelete(delete);
            default -> IO_EXEC.execute(delete);
        }
    }

    static void emitProgress(
            Context context, AiPackManifest.Pack pack, String state,
            long bytesDone, long bytesTotal, long installedBytes, String errorCode) {
        LIVE_STATES.put(pack.packId, state);
        dispatchEvent(AiPackStore.buildStatusJson(pack, state, bytesDone, bytesTotal, installedBytes, errorCode));
    }

    private static JSONObject currentStatusJson(Context context, AiPackManifest.Pack pack) {
        long total = pack.totalBytes();
        if (AiPackStore.isReady(context, pack)) {
            return AiPackStore.buildStatusJson(pack, "ready", total, total, AiPackStore.installedBytes(context, pack), null);
        }
        String live = LIVE_STATES.get(pack.packId);
        long done = AiPackStore.bytesDone(context, pack);
        if ("queued".equals(live) || "downloading".equals(live) || "verifying".equals(live) || "paused".equals(live)) {
            return AiPackStore.buildStatusJson(pack, live, done, total, 0L, null);
        }
        if (AiPackStore.hasPartFiles(context, pack)) {
            return AiPackStore.buildStatusJson(pack, "paused", done, total, 0L, null);
        }
        return AiPackStore.buildStatusJson(pack, "absent", 0L, total, 0L, null);
    }

    private static void enqueueWork(Context context, String packId, boolean allowMetered) {
        Constraints constraints = new Constraints.Builder()
                .setRequiredNetworkType(allowMetered ? NetworkType.CONNECTED : NetworkType.UNMETERED)
                .build();
        Data input = new Data.Builder()
                .putString(AiPackWorker.KEY_PACK_ID, packId)
                .putBoolean(AiPackWorker.KEY_ALLOW_METERED, allowMetered)
                .build();
        OneTimeWorkRequest req = new OneTimeWorkRequest.Builder(AiPackWorker.class)
                .setConstraints(constraints)
                .setInputData(input)
                .addTag(tagFor(packId))
                .build();
        WorkManager.getInstance(context)
                .beginUniqueWork(SERIAL_QUEUE_NAME, ExistingWorkPolicy.APPEND_OR_REPLACE, req)
                .enqueue();
    }

    private static String tagFor(String packId) {
        return "ai_pack_" + packId;
    }

    private static void dispatchEvent(JSONObject detail) {
        MAIN.post(() -> {
            WebView view = webViewRef.get();
            if (view == null) return;
            AiBridge.dispatchEvent(view, "dayrhythm:ai-pack-progress", detail);
        });
    }
}
