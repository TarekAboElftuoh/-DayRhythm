package app.dayrhythm.mobile;

import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageInstaller;
import android.content.pm.PackageManager;
import android.content.pm.Signature;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.app.PendingIntent;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.Arrays;
import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/**
 * In-place APK self-update. Runs on its own process-wide executor with the application context, so it
 * survives Activity recreation: download (with progress) -> signature/version check -> PackageInstaller.
 * Without the unknown-sources permission the verified APK waits in cache for installPending().
 */
final class ApkSelfUpdater {
    static final String ACTION_INSTALL_RESULT = "app.dayrhythm.mobile.APK_INSTALL_RESULT";

    interface Listener {
        /** percent 0-100, or -1 when the size is unknown. */
        void onProgress(int percent);

        /** Finished; ok=true means committed or isAwaitingPermission(), ok=false carries a user-facing reason. */
        void onFinished(boolean ok, String message);
    }

    private static final ExecutorService EXEC = Executors.newSingleThreadExecutor();
    private static final Handler MAIN = new Handler(Looper.getMainLooper());
    private static volatile Listener listener;
    private static volatile boolean running = false;
    private static volatile int lastPercent = 0;
    private static volatile boolean awaitingPermission = false;

    private ApkSelfUpdater() {
    }

    static void setListener(Listener l) {
        listener = l;
    }

    static boolean isRunning() {
        return running;
    }

    static int lastPercent() {
        return lastPercent;
    }

    static boolean isAwaitingPermission() {
        return awaitingPermission;
    }

    private static boolean canInstall(Context context) {
        return Build.VERSION.SDK_INT < Build.VERSION_CODES.O
                || context.getPackageManager().canRequestPackageInstalls();
    }

    static void openPermissionSettings(Context context) {
        context.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                Uri.parse("package:" + context.getPackageName())));
    }

    /** Commits the already verified APK once the permission is granted; false while it cannot. */
    static boolean installPending(Context context) {
        if (running || !awaitingPermission || !canInstall(context)) return false;
        awaitingPermission = false;
        running = true;
        final Context app = context.getApplicationContext();
        EXEC.execute(() -> {
            String error = null;
            try {
                commit(app, new File(app.getCacheDir(), "update.apk"));
            } catch (Exception e) {
                error = "تعذر تثبيت التحديث — حاول مرة أخرى";
            }
            running = false;
            notifyDone(error == null, error);
        });
        return true;
    }

    static void start(Context context, String apkUrl) {
        if (running || apkUrl == null || apkUrl.isEmpty()) return;
        running = true;
        lastPercent = 0;
        awaitingPermission = false;
        final Context app = context.getApplicationContext();
        EXEC.execute(() -> {
            File apk = new File(app.getCacheDir(), "update.apk");
            String error = null;
            try {
                download(apkUrl, apk);
                error = verify(app, apk);
                if (error == null) {
                    if (canInstall(app)) commit(app, apk);
                    else awaitingPermission = true;
                }
            } catch (Exception e) {
                error = "تعذر تنزيل التحديث — حاول مرة أخرى";
            }
            running = false;
            if (error != null) {
                //noinspection ResultOfMethodCallIgnored
                apk.delete();
            }
            notifyDone(error == null, error);
        });
    }

    private static void notifyProgress(int pct) {
        lastPercent = pct;
        MAIN.post(() -> {
            Listener l = listener;
            if (l != null) l.onProgress(pct);
        });
    }

    private static void notifyDone(boolean ok, String msg) {
        MAIN.post(() -> {
            Listener l = listener;
            if (l != null) l.onFinished(ok, msg);
        });
    }

    private static void download(String url, File dest) throws Exception {
        HttpURLConnection conn = (HttpURLConnection) new URL(url).openConnection();
        try {
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(30000);
            conn.setInstanceFollowRedirects(true);
            if (conn.getResponseCode() != 200) throw new java.io.IOException("HTTP " + conn.getResponseCode());
            long total = conn.getContentLengthLong();
            try (InputStream in = conn.getInputStream(); OutputStream out = new FileOutputStream(dest, false)) {
                byte[] buf = new byte[64 * 1024];
                long done = 0;
                int lastPct = -2;
                int n;
                while ((n = in.read(buf)) > 0) {
                    out.write(buf, 0, n);
                    done += n;
                    int pct = total > 0 ? (int) (done * 100 / total) : -1;
                    if (pct != lastPct) {
                        lastPct = pct;
                        notifyProgress(pct);
                    }
                }
            }
            if (total > 0 && dest.length() != total) throw new java.io.IOException("truncated download");
        } finally {
            conn.disconnect();
        }
    }

    /** Returns null when the APK is installable over the running app, else an Arabic reason. */
    private static String verify(Context ctx, File apk) {
        try {
            PackageManager pm = ctx.getPackageManager();
            boolean modern = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P;
            int flags = modern ? PackageManager.GET_SIGNING_CERTIFICATES : PackageManager.GET_SIGNATURES;
            PackageInfo archive = pm.getPackageArchiveInfo(apk.getAbsolutePath(), flags);
            if (archive == null || !ctx.getPackageName().equals(archive.packageName)) {
                return "ملف التحديث غير صالح";
            }
            PackageInfo installed = pm.getPackageInfo(ctx.getPackageName(), flags);
            long newCode = modern ? archive.getLongVersionCode() : archive.versionCode;
            if (newCode <= BuildConfig.VERSION_CODE) return "لديك أحدث إصدار بالفعل";
            if (!signers(archive, modern).equals(signers(installed, modern))) {
                return "توقيع التحديث لا يطابق التطبيق المثبّت";
            }
            return null;
        } catch (Exception e) {
            return "تعذر التحقق من ملف التحديث";
        }
    }

    private static Set<String> signers(PackageInfo info, boolean modern) {
        Signature[] sigs = null;
        if (modern) {
            if (info.signingInfo != null) sigs = info.signingInfo.getApkContentsSigners();
        } else {
            sigs = info.signatures;
        }
        Set<String> out = new HashSet<>();
        if (sigs != null) {
            for (Signature s : sigs) out.add(Arrays.toString(s.toByteArray()));
        }
        return out;
    }

    private static void commit(Context ctx, File apk) throws Exception {
        PackageInstaller installer = ctx.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(
                PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(ctx.getPackageName());
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        }
        int id = installer.createSession(params);
        try (PackageInstaller.Session session = installer.openSession(id)) {
            try (InputStream in = new FileInputStream(apk);
                 OutputStream out = session.openWrite("update.apk", 0, apk.length())) {
                byte[] buf = new byte[64 * 1024];
                int n;
                while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
                session.fsync(out);
            }
            Intent result = new Intent(ctx, ApkInstallResultReceiver.class).setAction(ACTION_INSTALL_RESULT);
            PendingIntent pi = PendingIntent.getBroadcast(ctx, id, result,
                    PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_MUTABLE);
            session.commit(pi.getIntentSender());
        }
    }
}
