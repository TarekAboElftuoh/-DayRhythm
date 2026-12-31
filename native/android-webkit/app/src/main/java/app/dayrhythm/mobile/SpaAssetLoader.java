package app.dayrhythm.mobile;

import android.content.Context;
import android.webkit.WebResourceResponse;

import androidx.webkit.WebViewAssetLoader;

import java.io.ByteArrayInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.HashMap;
import java.util.Map;

/** Serves the SPA from the newest Web OTA folder, falling back to the APK's bundled www assets. */
final class SpaAssetLoader {
    private volatile File bundle;
    private volatile String trial = "";

    // Select once per navigation, including hot updates. Lazy chunks stay on that same release.
    private void select(Context context) {
        if (context instanceof MainActivity activity) {
            var prefs = context.getSharedPreferences(MainActivity.PREFS_NAME, 0);
            String candidate = prefs.getString(WebOtaExtractor.TRIAL, "");
            if (!candidate.isEmpty() && candidate.equals(prefs.getString(GitHubUpdater.KEY_OTA_ACTIVE_DIR, ""))) {
                File root = new File(new File(context.getFilesDir(), GitHubUpdater.OTA_RELEASES_ROOT), candidate);
                if ((!candidate.equals(trial) && candidate.equals(prefs.getString(WebOtaExtractor.BOOTING, "")))
                        || !new File(root, "index.html").isFile()) {
                    WebOtaExtractor.finishTrial(context, candidate, false);
                } else if (!candidate.equals(trial)) {
                    trial = candidate;
                    prefs.edit().putString(WebOtaExtractor.BOOTING, candidate).commit();
                    activity.runOnUiThread(() -> watch(activity, candidate));
                }
            }
        }
        bundle = current(context);
    }

    /** The quick overlay stays on the running release until the main page has started the waiting one safely. */
    private static File current(Context context) {
        if (!GitHubUpdater.hasNewerOtaVersion(context)) return null;
        if (context instanceof MainActivity || !WebOtaExtractor.isStaged(context)) return GitHubUpdater.getOtaWwwDir(context);
        var prefs = context.getSharedPreferences(MainActivity.PREFS_NAME, 0);
        String name = prefs.getString("ota_previous", "");
        if (name.isEmpty() || !GitHubUpdater.isVersionNewer(prefs.getString("ota_previous_ver", ""), BuildConfig.VERSION_NAME)) return null;
        File previous = new File(new File(context.getFilesDir(), GitHubUpdater.OTA_RELEASES_ROOT), name);
        return new File(previous, "index.html").isFile() ? previous : null;
    }

    private void watch(MainActivity activity, String candidate) {
        activity.webView().postDelayed(() -> {
            if (activity.isDestroyed() || activity.isFinishing() || !trial.equals(candidate)) return;
            if (!MainActivity.isInForeground) { watch(activity, candidate); return; }
            trial = "";
            new Thread(() -> {
                if (WebOtaExtractor.finishTrial(activity, candidate, false)) activity.runOnUiThread(() -> {
                    if (activity.isDestroyed()) return;
                    activity.webView().clearCache(true);
                    activity.webView().loadUrl(MainActivity.APP_ORIGIN + "?rollback=" + System.currentTimeMillis());
                });
            }, "DayRhythmRollback").start();
        }, 30_000L);
    }

    // AppModals sends setBackRootState from its mount effect, after the shell rendered.
    void appReady(MainActivity activity) {
        String loaded = trial;
        if (loaded.isEmpty() || bundle == null || !loaded.equals(bundle.getName())) return;
        trial = "";
        new Thread(() -> WebOtaExtractor.finishTrial(activity, loaded, true), "DayRhythmReady").start();
    }

    static WebViewAssetLoader build(Context context) {
        SpaAssetLoader loader = context instanceof MainActivity activity ? activity.assetsLoader : new SpaAssetLoader();
        loader.bundle = current(context);
        return new WebViewAssetLoader.Builder()
                .setDomain(MainActivity.APP_HOST)
                .addPathHandler("/", path -> {
                    String clean = path == null ? "" : path.replaceFirst("^/+", "").replace("..", "");
                    if (clean.isEmpty()) clean = "index.html";

                    Map<String, String> headers = new HashMap<>();
                    headers.put("Cross-Origin-Opener-Policy", "same-origin-allow-popups");

                    if ("api/health".equals(clean)) {
                        byte[] json = ("{\"ok\":true,\"mode\":\"android_webkit_assetloader\",\"version\":\""
                                + BuildConfig.VERSION_NAME + "\"}").getBytes(StandardCharsets.UTF_8);
                        return new WebResourceResponse(
                                "application/json",
                                "UTF-8",
                                200,
                                "OK",
                                headers,
                                new ByteArrayInputStream(json)
                        );
                    }

                    String resolved = clean;
                    if ("index.html".equals(clean)) loader.select(context);
                    File selected = loader.bundle;
                    InputStream stream = open(context, selected, clean);
                    if (stream == null && clean.contains(".")) {
                        return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found", headers,
                                new ByteArrayInputStream(new byte[0]));
                    }
                    if (stream == null) {
                        resolved = "index.html";
                        stream = open(context, selected, "index.html");
                    }

                    if (stream == null) {
                        byte[] fallback = "<!doctype html><html dir=\"rtl\" lang=\"ar\"><body style=\"background:#000;color:#fff;font-family:sans-serif;padding:32px;text-align:center\"><h2>جاري تحميل إيقاع اليوم...</h2></body></html>"
                                .getBytes(StandardCharsets.UTF_8);
                        return new WebResourceResponse(
                                "text/html",
                                "UTF-8",
                                200,
                                "OK",
                                headers,
                                new ByteArrayInputStream(fallback)
                        );
                    }

                    if (resolved.endsWith(".html")) {
                        headers.put("Cache-Control", "no-cache, no-store, must-revalidate");
                    }
                    return new WebResourceResponse(
                            guessMime(resolved),
                            "UTF-8",
                            200,
                            "OK",
                            headers,
                            stream
                    );
                })
                .build();
    }

    static InputStream tryOpenOtaOrAsset(Context context, String relativePath) {
        File root = GitHubUpdater.hasNewerOtaVersion(context) ? GitHubUpdater.getOtaWwwDir(context) : null;
        return open(context, root, relativePath);
    }

    static InputStream open(Context context, File root, String path) {
        if (root == null) return tryOpenAsset(context, "www/" + path);
        try { return new FileInputStream(new File(root, path)); }
        catch (IOException missing) { return null; }
    }

    private static InputStream tryOpenAsset(Context context, String assetPath) {
        try {
            return context.getAssets().open(assetPath);
        } catch (IOException e) {
            return null;
        }
    }

    private static String guessMime(String name) {
        String lower = name.toLowerCase();
        if (lower.endsWith(".html")) return "text/html";
        if (lower.endsWith(".js") || lower.endsWith(".mjs")) return "application/javascript";
        if (lower.endsWith(".css")) return "text/css";
        if (lower.endsWith(".json")) return "application/json";
        if (lower.endsWith(".webmanifest")) return "application/manifest+json";
        if (lower.endsWith(".png")) return "image/png";
        if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
        if (lower.endsWith(".svg")) return "image/svg+xml";
        if (lower.endsWith(".ico")) return "image/x-icon";
        if (lower.endsWith(".woff2")) return "font/woff2";
        if (lower.endsWith(".woff")) return "font/woff";
        if (lower.endsWith(".ttf")) return "font/ttf";
        if (lower.endsWith(".mp3")) return "audio/mpeg";
        if (lower.endsWith(".wav")) return "audio/wav";
        return "application/octet-stream";
    }
}
