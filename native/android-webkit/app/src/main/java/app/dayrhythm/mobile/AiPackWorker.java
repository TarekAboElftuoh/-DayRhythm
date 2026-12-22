package app.dayrhythm.mobile;

import android.content.Context;
import android.net.ConnectivityManager;
import android.os.SystemClock;

import androidx.annotation.NonNull;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.util.concurrent.TimeUnit;

import okhttp3.OkHttpClient;
import okhttp3.Request;
import okhttp3.Response;
import okhttp3.ResponseBody;

public final class AiPackWorker extends Worker {
    static final String KEY_PACK_ID = "packId";
    static final String KEY_ALLOW_METERED = "allowMetered";
    private static final long PROGRESS_THROTTLE_MS = 500L;

    private static final OkHttpClient HTTP = new OkHttpClient.Builder()
            .connectTimeout(20, TimeUnit.SECONDS)
            .readTimeout(45, TimeUnit.SECONDS)
            .followRedirects(true)
            .followSslRedirects(false)
            .addNetworkInterceptor(chain -> {
                if (!chain.request().isHttps()) {
                    throw new IOException("HTTPS required for model downloads");
                }
                return chain.proceed(chain.request());
            })
            .build();

    public AiPackWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        String packId = getInputData().getString(KEY_PACK_ID);
        boolean allowMetered = getInputData().getBoolean(KEY_ALLOW_METERED, false);
        AiPackManifest manifest = AiPackManifest.load(ctx);
        AiPackManifest.Pack pack = manifest.find(packId);
        if (pack == null || !pack.isDownloadable()) {
            return Result.failure();
        }
        if (AiPackStore.isReady(ctx, pack)) {
            AiPackController.emitProgress(ctx, pack, "ready",
                    pack.totalBytes(), pack.totalBytes(), AiPackStore.installedBytes(ctx, pack), null);
            return Result.success();
        }
        if (!allowMetered && isMetered(ctx)) {
            AiPackController.emitProgress(ctx, pack, "error",
                    AiPackStore.bytesDone(ctx, pack), pack.totalBytes(), 0L, "metered_blocked");
            return Result.failure();
        }

        long totalBytes = pack.totalBytes();
        long remaining = Math.max(0L, totalBytes - AiPackStore.bytesDone(ctx, pack));
        if (!AiPackStore.hasEnoughSpace(ctx, remaining)) {
            AiPackController.emitProgress(ctx, pack, "error",
                    AiPackStore.bytesDone(ctx, pack), totalBytes, 0L, "no_space");
            return Result.failure();
        }

        File versionDir = AiPackStore.packVersionDir(ctx, pack);
        if (!versionDir.exists() && !versionDir.mkdirs()) {
            AiPackController.emitProgress(ctx, pack, "error", 0L, totalBytes, 0L, "no_space");
            return Result.failure();
        }

        long lastEmit = 0L;
        for (AiPackManifest.PackFile pf : pack.files) {
            if (isStopped()) return handleStopped(ctx, pack);
            File fin = AiPackStore.finalFile(ctx, pack, pf);
            if (fin.isFile() && AiPackStore.verifyFileSha256(fin, pf.sha256)) continue;

            Result fileResult = downloadSingleFile(ctx, pack, pf, totalBytes, lastEmit);
            if (fileResult != null) return fileResult;
            lastEmit = SystemClock.elapsedRealtime();
        }

        if (isStopped()) return handleStopped(ctx, pack);
        try {
            AiPackStore.writeReadyMarker(ctx, pack);
        } catch (IOException e) {
            AiPackController.emitProgress(ctx, pack, "error",
                    AiPackStore.bytesDone(ctx, pack), totalBytes, 0L, "no_space");
            return Result.failure();
        }
        AiPackController.emitProgress(ctx, pack, "ready",
                totalBytes, totalBytes, AiPackStore.installedBytes(ctx, pack), null);
        return Result.success();
    }

    private Result downloadSingleFile(
            Context ctx, AiPackManifest.Pack pack, AiPackManifest.PackFile pf,
            long packTotal, long lastEmitIn) {
        File part = AiPackStore.partFile(ctx, pack, pf);
        File fin = AiPackStore.finalFile(ctx, pack, pf);
        long offset = part.isFile() ? part.length() : 0L;
        long lastEmit = lastEmitIn;

        Request.Builder rb = new Request.Builder().url(pf.url);
        if (offset > 0L) rb.header("Range", "bytes=" + offset + "-");

        try (Response resp = HTTP.newCall(rb.build()).execute()) {
            int code = resp.code();
            boolean append = offset > 0L && code == 206;
            if (code == 416 && offset > 0L) {
                part.delete();
                return downloadSingleFile(ctx, pack, pf, packTotal, lastEmit);
            }
            if (code != 200 && code != 206) {
                AiPackController.emitProgress(ctx, pack, "error",
                        AiPackStore.bytesDone(ctx, pack), packTotal, 0L, "http");
                return Result.failure();
            }
            if (offset > 0L && code == 200) {
                // Server ignored Range: restart cleanly from byte 0.
                part.delete();
                append = false;
            }
            ResponseBody body = resp.body();
            if (body == null) {
                AiPackController.emitProgress(ctx, pack, "error",
                        AiPackStore.bytesDone(ctx, pack), packTotal, 0L, "http");
                return Result.failure();
            }
            byte[] buf = new byte[65536];
            try (InputStream in = body.byteStream();
                 FileOutputStream fos = new FileOutputStream(part, append)) {
                int n;
                while ((n = in.read(buf)) > 0) {
                    if (isStopped()) {
                        fos.flush();
                        return handleStopped(ctx, pack);
                    }
                    fos.write(buf, 0, n);
                    long now = SystemClock.elapsedRealtime();
                    if (now - lastEmit >= PROGRESS_THROTTLE_MS) {
                        lastEmit = now;
                        AiPackController.emitProgress(ctx, pack, "downloading",
                                AiPackStore.bytesDone(ctx, pack), packTotal, 0L, null);
                    }
                }
                fos.flush();
                fos.getFD().sync();
            }
        } catch (IOException e) {
            if (isStopped()) return handleStopped(ctx, pack);
            AiPackController.emitProgress(ctx, pack, "error",
                    AiPackStore.bytesDone(ctx, pack), packTotal, 0L, "network");
            return Result.failure();
        }

        AiPackController.emitProgress(ctx, pack, "verifying",
                AiPackStore.bytesDone(ctx, pack), packTotal, 0L, null);
        if (!AiPackStore.verifyFileSha256(part, pf.sha256)) {
            part.delete();
            AiPackController.emitProgress(ctx, pack, "corrupt",
                    AiPackStore.bytesDone(ctx, pack), packTotal, 0L, "hash_mismatch");
            return Result.failure();
        }
        if (fin.exists()) fin.delete();
        if (!part.renameTo(fin)) {
            AiPackController.emitProgress(ctx, pack, "error",
                    AiPackStore.bytesDone(ctx, pack), packTotal, 0L, "no_space");
            return Result.failure();
        }
        return null;
    }

    private Result handleStopped(Context ctx, AiPackManifest.Pack pack) {
        if (AiPackController.isExplicitlyPausedOrDeleted(pack.packId)) {
            return Result.failure();
        }
        // System time-limit or constraint stop: retry and continue from the same byte.
        return Result.retry();
    }

    private static boolean isMetered(Context ctx) {
        ConnectivityManager cm = (ConnectivityManager) ctx.getSystemService(Context.CONNECTIVITY_SERVICE);
        return cm != null && cm.isActiveNetworkMetered();
    }
}
