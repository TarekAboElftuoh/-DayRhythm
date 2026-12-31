package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.security.DigestInputStream;
import java.security.MessageDigest;
import java.util.Locale;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/** Downloads and extracts the Web OTA zip; GitHubUpdater handles release lookup and versions. */
final class WebOtaExtractor {
    private static final int MAX_ENTRIES = 2000;
    private static final long MAX_ENTRY_BYTES = 20L * 1024L * 1024L;
    private static final long MAX_TOTAL_BYTES = 64L * 1024L * 1024L;

    /** Lock-free atomic Web OTA update verified against the release's signed manifest. */
    static boolean downloadAndApply(Context context, String zipUrl, String tagName) {
        if (context == null || !TrustedUpdateUrl.isTrustedReleaseAssetUrl(zipUrl, ".zip")) {
            return false;
        }
        String ua = "DayRhythm-Android/" + GitHubUpdater.getEffectiveLocalVersion(context);
        String expectedSha256 = UpdateManifestVerifier.verifyAssetSha256(zipUrl, tagName, ua);
        return expectedSha256 != null && downloadAndApply(context, zipUrl, tagName, expectedSha256);
    }

    /**
     * Lock-free atomic Web OTA update: enforces trusted HTTPS origin/redirects, mandatory SHA-256
     * verification (from a signed manifest), safe zip extraction (Zip Slip & size limits), and
     * bundle structure checks before flipping the active SharedPreferences pointer.
     */
    static synchronized boolean downloadAndApply(Context context, String zipUrl, String tagName, String expectedSha256) {
        if (context == null || !TrustedUpdateUrl.isTrustedReleaseAssetUrl(zipUrl, ".zip")
                || !UpdateManifestVerifier.isValidSha256Hex(expectedSha256)) {
            return false;
        }
        SharedPreferences prefs = context.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE);
        // A bundle still on trial or already rolled back is not worth downloading again.
        if (prefs.contains(TRIAL) || expectedSha256.equals(prefs.getString("ota_failed", ""))) return false;

        String safeTag = (tagName == null ? "rel" : tagName).replaceAll("[^a-zA-Z0-9._-]", "");
        if (safeTag.isEmpty()) safeTag = "rel";
        String folderName = safeTag + "_" + java.util.UUID.randomUUID();

        File releasesRoot = new File(context.getFilesDir(), GitHubUpdater.OTA_RELEASES_ROOT);
        File targetDir = new File(releasesRoot, folderName);
        if (!targetDir.mkdirs()) return false;

        HttpURLConnection conn = null;
        try {
            String ua = "DayRhythm-Android/" + GitHubUpdater.getEffectiveLocalVersion(context);
            conn = TrustedUpdateUrl.openTrustedDownload(zipUrl, ".zip", ua, 15000, 45000);
            if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) {
                deleteRecursively(targetDir);
                return false;
            }

            MessageDigest digest = MessageDigest.getInstance("SHA-256");
            InputStream rawIn = new BufferedInputStream(conn.getInputStream());
            InputStream meteredIn = new DigestInputStream(rawIn, digest);

            String canonicalTarget = targetDir.getCanonicalPath() + File.separator;
            try (InputStream sourceIn = meteredIn; ZipInputStream zis = new ZipInputStream(sourceIn)) {
                extractArchiveSafely(zis, targetDir, canonicalTarget);
                byte[] drain = new byte[4096];
                while (sourceIn.read(drain) > 0) {
                    // Drain any trailing bytes so the SHA-256 covers the complete zip payload.
                }
            }

            if (!UpdateManifestVerifier.matchesSha256Bytes(digest.digest(), expectedSha256.trim())) {
                deleteRecursively(targetDir);
                return false;
            }
            if (!isValidWebBundle(targetDir)) {
                deleteRecursively(targetDir);
                return false;
            }

            String cleanVer = tagName == null ? "" : tagName.replaceFirst("^[vV]", "").trim();
            return prefs.edit().putString(TRIAL, folderName).putString("ota_trial_hash", expectedSha256)
                    .putString("ota_previous", prefs.getString(GitHubUpdater.KEY_OTA_ACTIVE_DIR, ""))
                    .putString("ota_previous_ver", prefs.getString(GitHubUpdater.KEY_OTA_VERSION, ""))
                    .putString(GitHubUpdater.KEY_OTA_ACTIVE_DIR, folderName)
                    .putString(GitHubUpdater.KEY_OTA_VERSION, cleanVer).commit();
        } catch (Exception ignored) {
            deleteRecursively(targetDir);
            return false;
        } finally {
            if (conn != null) conn.disconnect();
        }
    }

    static final String TRIAL = "ota_trial";
    static final String BOOTING = "ota_booting";

    static void prepareStartup(Context context) {
        SharedPreferences prefs = context.getSharedPreferences(MainActivity.PREFS_NAME, 0);
        String trial = prefs.getString(TRIAL, "");
        if (!trial.isEmpty() && (!trial.equals(prefs.getString(GitHubUpdater.KEY_OTA_ACTIVE_DIR, ""))
                || !GitHubUpdater.isVersionNewer(prefs.getString(GitHubUpdater.KEY_OTA_VERSION, ""), BuildConfig.VERSION_NAME))) {
            prefs.edit().remove(TRIAL).remove(BOOTING).remove("ota_previous").remove("ota_previous_ver")
                    .remove("ota_trial_hash").apply();
        }
    }

    /** Downloaded, but no page has started on it yet: it waits for the next launch. */
    static boolean isStaged(Context context) {
        return isStaged(context.getSharedPreferences(MainActivity.PREFS_NAME, 0));
    }

    static boolean isStaged(SharedPreferences prefs) {
        String trial = prefs.getString(TRIAL, "");
        return sameTrial(trial, trial, prefs.getString(GitHubUpdater.KEY_OTA_ACTIVE_DIR, ""))
                && !trial.equals(prefs.getString(BOOTING, ""));
    }

    static boolean sameTrial(String loaded, String trial, String active) {
        return !loaded.isEmpty() && loaded.equals(trial) && trial.equals(active);
    }

    static synchronized boolean finishTrial(Context context, String loaded, boolean ready) {
        SharedPreferences prefs = context.getSharedPreferences(MainActivity.PREFS_NAME, 0);
        if (!settle(prefs, loaded, ready)) return false;
        if (ready) GitHubUpdater.cleanupOldOtaReleases(context);
        return true;
    }

    static boolean settle(SharedPreferences prefs, String loaded, boolean ready) {
        String trial = prefs.getString(TRIAL, "");
        String active = prefs.getString(GitHubUpdater.KEY_OTA_ACTIVE_DIR, "");
        if (!sameTrial(loaded, trial, active)) return false;
        SharedPreferences.Editor edit = prefs.edit().remove(TRIAL).remove(BOOTING)
                .remove("ota_previous").remove("ota_previous_ver").remove("ota_trial_hash");
        if (!ready) {
            edit.putString(GitHubUpdater.KEY_OTA_ACTIVE_DIR, prefs.getString("ota_previous", ""))
                    .putString(GitHubUpdater.KEY_OTA_VERSION, prefs.getString("ota_previous_ver", ""))
                    .putString("ota_failed", prefs.getString("ota_trial_hash", ""));
        }
        return edit.commit();
    }

    private static void extractArchiveSafely(ZipInputStream zis, File targetDir, String canonicalTarget)
            throws IOException {
        byte[] buffer = new byte[8192];
        int entries = 0;
        long totalBytes = 0L;
        ZipEntry entry;
        while ((entry = zis.getNextEntry()) != null) {
            if (++entries > MAX_ENTRIES) throw new IOException("Too many zip entries");
            String name = entry.getName();
            if (!isSafeEntryName(name)) throw new IOException("Unsafe zip entry name");

            File outFile = new File(targetDir, name);
            String canonicalOut = outFile.getCanonicalPath();
            if (entry.isDirectory() && (canonicalOut + File.separator).equals(canonicalTarget)) {
                zis.closeEntry();
                continue;
            }
            if (!canonicalOut.startsWith(canonicalTarget)) {
                throw new IOException("Zip Slip detected");
            }

            if (entry.isDirectory()) {
                //noinspection ResultOfMethodCallIgnored
                outFile.mkdirs();
            } else {
                File parent = outFile.getParentFile();
                if (parent != null && !parent.exists()) {
                    //noinspection ResultOfMethodCallIgnored
                    parent.mkdirs();
                }
                long entryBytes = 0L;
                try (FileOutputStream fos = new FileOutputStream(outFile)) {
                    int len;
                    while ((len = zis.read(buffer)) > 0) {
                        entryBytes += len;
                        totalBytes += len;
                        if (entryBytes > MAX_ENTRY_BYTES || totalBytes > MAX_TOTAL_BYTES) {
                            throw new IOException("Zip size limit exceeded");
                        }
                        fos.write(buffer, 0, len);
                    }
                }
            }
            zis.closeEntry();
        }
    }

    private static boolean isSafeEntryName(String name) {
        if (name == null || name.isEmpty()) return false;
        if (name.indexOf('\0') >= 0 || name.indexOf('\\') >= 0 || name.indexOf(':') >= 0) return false;
        if (name.startsWith("/")) return false;
        String[] parts = name.split("/");
        for (String part : parts) {
            if ("..".equals(part)) return false;
        }
        return true;
    }

    private static boolean isValidWebBundle(File targetDir) {
        File indexFile = new File(targetDir, "index.html");
        if (!indexFile.exists() || !indexFile.isFile() || indexFile.length() < 64) return false;
        File assetsDir = new File(targetDir, "assets");
        File[] assets = assetsDir.isDirectory() ? assetsDir.listFiles() : null;
        if (assets == null || assets.length == 0) return false;
        try (InputStream in = new FileInputStream(indexFile)) {
            byte[] head = new byte[1024];
            int n = in.read(head);
            if (n <= 0) return false;
            String snippet = new String(head, 0, n, StandardCharsets.UTF_8).toLowerCase(Locale.US);
            return snippet.contains("<!doctype html") || snippet.contains("<html");
        } catch (IOException ignored) {
            return false;
        }
    }

    static void deleteRecursively(File f) {
        if (f == null || !f.exists()) return;
        if (f.isDirectory()) {
            File[] children = f.listFiles();
            if (children != null) {
                for (File c : children) {
                    deleteRecursively(c);
                }
            }
        }
        //noinspection ResultOfMethodCallIgnored
        f.delete();
    }
}
