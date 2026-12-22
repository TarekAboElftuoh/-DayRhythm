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

    /** Lock-free atomic Web OTA update without an expected checksum. */
    static boolean downloadAndApply(Context context, String zipUrl, String tagName) {
        return downloadAndApply(context, zipUrl, tagName, null);
    }

    /**
     * Lock-free atomic Web OTA update: enforces trusted HTTPS origin/redirects, safe zip
     * extraction (Zip Slip & size limits), optional SHA-256 verification, and bundle structure
     * checks before flipping the active SharedPreferences pointer.
     */
    static boolean downloadAndApply(Context context, String zipUrl, String tagName, String expectedSha256) {
        if (context == null || !TrustedUpdateUrl.isTrustedReleaseAssetUrl(zipUrl, ".zip")) {
            return false;
        }

        String safeTag = (tagName == null ? "rel" : tagName).replaceAll("[^a-zA-Z0-9._-]", "");
        if (safeTag.isEmpty()) safeTag = "rel";
        String folderName = safeTag + "_" + (System.currentTimeMillis() / 1000L);

        File releasesRoot = new File(context.getFilesDir(), GitHubUpdater.OTA_RELEASES_ROOT);
        File targetDir = new File(releasesRoot, folderName);
        deleteRecursively(targetDir);
        //noinspection ResultOfMethodCallIgnored
        targetDir.mkdirs();

        HttpURLConnection conn = null;
        try {
            String ua = "DayRhythm-Android/" + GitHubUpdater.getEffectiveLocalVersion(context);
            conn = TrustedUpdateUrl.openTrustedDownload(zipUrl, ".zip", ua, 15000, 45000);
            if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) {
                deleteRecursively(targetDir);
                return false;
            }

            boolean verifyHash = expectedSha256 != null && !expectedSha256.trim().isEmpty();
            MessageDigest digest = verifyHash ? MessageDigest.getInstance("SHA-256") : null;
            InputStream rawIn = new BufferedInputStream(conn.getInputStream());
            InputStream meteredIn = digest != null ? new DigestInputStream(rawIn, digest) : rawIn;

            String canonicalTarget = targetDir.getCanonicalPath() + File.separator;
            try (InputStream sourceIn = meteredIn; ZipInputStream zis = new ZipInputStream(sourceIn)) {
                extractArchiveSafely(zis, targetDir, canonicalTarget);
                if (digest != null) {
                    byte[] drain = new byte[4096];
                    while (sourceIn.read(drain) > 0) {
                        // Drain any trailing bytes so the SHA-256 covers the complete zip payload.
                    }
                }
            }

            if (digest != null && !matchesSha256(digest.digest(), expectedSha256.trim())) {
                deleteRecursively(targetDir);
                return false;
            }
            if (!isValidWebBundle(targetDir)) {
                deleteRecursively(targetDir);
                return false;
            }

            String cleanVer = tagName == null ? "" : tagName.replaceFirst("^[vV]", "").trim();
            SharedPreferences prefs = context.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                    .putString(GitHubUpdater.KEY_OTA_ACTIVE_DIR, folderName)
                    .putString(GitHubUpdater.KEY_OTA_VERSION, cleanVer)
                    .apply();
            return true;
        } catch (Exception ignored) {
            deleteRecursively(targetDir);
            return false;
        } finally {
            if (conn != null) conn.disconnect();
        }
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

    private static boolean matchesSha256(byte[] actual, String expectedHex) {
        if (actual == null || expectedHex.length() != 64) return false;
        StringBuilder sb = new StringBuilder(64);
        for (byte b : actual) {
            sb.append(String.format(Locale.US, "%02x", b & 0xff));
        }
        return MessageDigest.isEqual(
                sb.toString().getBytes(StandardCharsets.US_ASCII),
                expectedHex.toLowerCase(Locale.US).getBytes(StandardCharsets.US_ASCII)
        );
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
