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
    private SpaAssetLoader() {
    }

    static WebViewAssetLoader build(Context context) {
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
                    InputStream stream = tryOpenOtaOrAsset(context, clean);
                    if (stream == null) {
                        resolved = "index.html";
                        stream = tryOpenOtaOrAsset(context, "index.html");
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

    private static InputStream tryOpenOtaOrAsset(Context context, String relativePath) {
        try {
            if (GitHubUpdater.hasNewerOtaVersion(context)) {
                File otaRoot = GitHubUpdater.getOtaWwwDir(context);
                File otaFile = new File(otaRoot, relativePath);
                if (otaFile.exists() && otaFile.isFile()) {
                    return new FileInputStream(otaFile);
                }
            }
        } catch (Exception ignored) {
        }
        return tryOpenAsset(context, "www/" + relativePath);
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
