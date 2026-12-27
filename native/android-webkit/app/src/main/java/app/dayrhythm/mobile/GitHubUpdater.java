package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.File;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;

public class GitHubUpdater {
    public static final String KEY_OTA_VERSION = "ota_web_version";
    public static final String KEY_OTA_ACTIVE_DIR = "ota_active_release_dir";
    public static final String OTA_RELEASES_ROOT = "ota_releases";
    public static final String LEGACY_OTA_WWW_DIR = "ota_www";

    public static class UpdateInfo {
        public final boolean hasUpdate;
        public final String latestTag;
        public final String apkDownloadUrl;
        public final String webOtaZipUrl;
        /** A newer native APK exists; independent of the web OTA version. */
        public final boolean apkNeeded;

        public UpdateInfo(boolean hasUpdate, String latestTag, String apkDownloadUrl, String webOtaZipUrl,
                          boolean apkNeeded) {
            this.apkNeeded = apkNeeded;
            this.hasUpdate = hasUpdate;
            this.latestTag = latestTag;
            this.apkDownloadUrl = apkDownloadUrl;
            this.webOtaZipUrl = webOtaZipUrl;
        }
    }

    public static File getOtaWwwDir(Context context) {
        if (context != null) {
            try {
                SharedPreferences prefs = context.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE);
                String folderName = prefs.getString(KEY_OTA_ACTIVE_DIR, "");
                if (folderName != null && !folderName.trim().isEmpty()) {
                    File candidate = new File(new File(context.getFilesDir(), OTA_RELEASES_ROOT), folderName.trim());
                    if (new File(candidate, "index.html").exists()) {
                        return candidate;
                    }
                }
            } catch (Exception ignored) {
            }
        }
        return new File(context.getFilesDir(), LEGACY_OTA_WWW_DIR);
    }

    public static void cleanupOldOtaReleases(Context context) {
        if (context == null) return;
        try {
            File root = new File(context.getFilesDir(), OTA_RELEASES_ROOT);
            if (!root.exists() || !root.isDirectory()) return;
            String activePath = getOtaWwwDir(context).getCanonicalPath();
            File[] children = root.listFiles();
            if (children == null) return;
            for (File child : children) {
                if (!child.getCanonicalPath().equals(activePath)) {
                    WebOtaExtractor.deleteRecursively(child);
                }
            }
        } catch (Exception ignored) {
        }
    }

    public static String getEffectiveLocalVersion(Context context) {
        String baseVer = BuildConfig.VERSION_NAME;
        if (context == null) return baseVer;
        try {
            File indexFile = new File(getOtaWwwDir(context), "index.html");
            if (indexFile.exists()) {
                SharedPreferences prefs = context.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE);
                String otaVer = prefs.getString(KEY_OTA_VERSION, "");
                if (otaVer != null && !otaVer.trim().isEmpty() && isVersionNewer(otaVer, baseVer)) {
                    return otaVer.replaceFirst("^[vV]", "");
                }
            }
        } catch (Exception ignored) {
        }
        return baseVer;
    }

    public static boolean hasNewerOtaVersion(Context context) {
        if (context == null) return false;
        try {
            SharedPreferences prefs = context.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE);
            String otaVer = prefs.getString(KEY_OTA_VERSION, "");
            String baseVer = BuildConfig.VERSION_NAME;
            if (otaVer != null && !otaVer.trim().isEmpty() && isVersionNewer(otaVer, baseVer)) {
                File otaRoot = getOtaWwwDir(context);
                return new File(otaRoot, "index.html").exists();
            }
        } catch (Exception ignored) {
        }
        return false;
    }

    public static UpdateInfo checkLatestRelease() { return checkLatestRelease(null); }

    public static UpdateInfo checkLatestRelease(Context context) {
        String repo = BuildConfig.GITHUB_REPO;
        if (repo == null || repo.trim().isEmpty() || !repo.contains("/")) return null;
        HttpURLConnection conn = null;
        try {
            URL url = new URL("https://api.github.com/repos/" + repo.trim() + "/releases/latest");
            conn = (HttpURLConnection) url.openConnection();
            conn.setConnectTimeout(10000);
            conn.setReadTimeout(10000);
            conn.setRequestMethod("GET");
            conn.setRequestProperty("Accept", "application/vnd.github+json");
            conn.setRequestProperty("User-Agent", "DayRhythm-Android/" + getEffectiveLocalVersion(context));
            if (conn.getResponseCode() != 200) return null;
            StringBuilder sb = new StringBuilder();
            try (BufferedReader br = new BufferedReader(
                    new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
            }

            JSONObject json = new JSONObject(sb.toString());
            String tag = json.optString("tag_name", "").trim();
            JSONArray assets = json.optJSONArray("assets");
            String apkUrl = "";
            String webZipUrl = "";
            String nativeJsonUrl = "";
            if (assets != null) {
                for (int i = 0; i < assets.length(); i++) {
                    JSONObject asset = assets.optJSONObject(i);
                    if (asset == null) continue;
                    String name = asset.optString("name", "");
                    String dl = asset.optString("browser_download_url", "");
                    if ("dayrhythm-web-ota.zip".equalsIgnoreCase(name)
                            && TrustedUpdateUrl.isTrustedReleaseAssetUrl(dl, ".zip")) {
                        webZipUrl = dl;
                    } else if ("android-native.json".equalsIgnoreCase(name)
                            && TrustedUpdateUrl.isTrustedReleaseAssetUrl(dl, "android-native.json")) {
                        nativeJsonUrl = dl;
                    } else if (name.toLowerCase(java.util.Locale.US).endsWith(".apk")
                            && TrustedUpdateUrl.isTrustedReleaseAssetUrl(dl, ".apk")) {
                        apkUrl = dl;
                    }
                }
            }

            if (tag.isEmpty() || (apkUrl.isEmpty() && webZipUrl.isEmpty())) {
                return null;
            }

            String localVer = getEffectiveLocalVersion(context);
            boolean newer = isVersionNewer(tag, "v" + localVer);
            boolean apkNeeded = isApkNewer(tag, nativeJsonUrl);
            // Native change (or no android-native.json to rule one out) with no APK: hold the web update too.
            if (apkNeeded && apkUrl.isEmpty()) return new UpdateInfo(false, tag, "", "", false);
            return new UpdateInfo(newer, tag, apkUrl, webZipUrl, apkNeeded);
        } catch (Exception ignored) {
            return null;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    /**
     * Native APK check against the installed build (BuildConfig), never the web OTA version.
     * android-native.json: same nativeRev means web-only; a differing one needs a higher versionCode.
     * Without a versionCode, falls back to the tag vs VERSION_NAME.
     */
    private static boolean isApkNewer(String tag, String nativeJsonUrl) {
        JSONObject meta = readNativeJson(nativeJsonUrl);
        long remoteCode = meta.optLong("versionCode", 0L);
        if (remoteCode <= 0L) return isVersionNewer(tag, "v" + BuildConfig.VERSION_NAME);
        // An empty or missing rev on either side never matches, leaving the versionCode check.
        String remoteRev = meta.optString("nativeRev", "").trim();
        boolean sameNative = !remoteRev.isEmpty() && remoteRev.equalsIgnoreCase(BuildConfig.NATIVE_REV);
        return !sameNative && remoteCode > BuildConfig.VERSION_CODE;
    }

    /** Empty object when the asset is absent or unreadable. */
    private static JSONObject readNativeJson(String url) {
        if (!TrustedUpdateUrl.isTrustedReleaseAssetUrl(url, "android-native.json")) return new JSONObject();
        HttpURLConnection c = null;
        try {
            c = TrustedUpdateUrl.openTrustedDownload(
                    url, "android-native.json", "DayRhythm-Android/" + BuildConfig.VERSION_NAME, 10000, 10000);
            if (c.getResponseCode() != 200) return new JSONObject();
            StringBuilder sb = new StringBuilder();
            try (BufferedReader br = new BufferedReader(new InputStreamReader(c.getInputStream(), StandardCharsets.UTF_8))) {
                String line;
                while ((line = br.readLine()) != null) sb.append(line);
            }
            return new JSONObject(sb.toString());
        } catch (Exception e) {
            return new JSONObject();
        } finally {
            if (c != null) c.disconnect();
        }
    }

    public static boolean downloadAndApplyWebOta(Context context, String zipUrl, String tagName) {
        return WebOtaExtractor.downloadAndApply(context, zipUrl, tagName);
    }

    public static boolean isVersionNewer(String remoteTag, String localTag) {
        String r = remoteTag.replaceFirst("^[vV]", "");
        String l = localTag.replaceFirst("^[vV]", "");
        String[] rp = r.split("\\.");
        String[] lp = l.split("\\.");
        int len = Math.max(rp.length, lp.length);
        for (int i = 0; i < len; i++) {
            int rv = parseIntSafe(i < rp.length ? rp[i] : "0");
            int lv = parseIntSafe(i < lp.length ? lp[i] : "0");
            if (rv > lv) return true;
            if (rv < lv) return false;
        }
        return false;
    }

    private static int parseIntSafe(String raw) {
        try {
            String digits = raw.replaceAll("[^0-9]", "");
            return digits.isEmpty() ? 0 : Integer.parseInt(digits);
        } catch (Exception e) {
            return 0;
        }
    }
}
