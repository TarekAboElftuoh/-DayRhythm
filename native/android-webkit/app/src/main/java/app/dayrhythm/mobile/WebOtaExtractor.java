package app.dayrhythm.mobile;

import android.content.Context;
import android.content.SharedPreferences;

import java.io.BufferedInputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.util.zip.ZipEntry;
import java.util.zip.ZipInputStream;

/** Downloads and extracts the Web OTA zip; GitHubUpdater handles release lookup and versions. */
final class WebOtaExtractor {
    /**
     * Lock-free atomic Web OTA update: extracts dayrhythm-web-ota.zip into a fresh versioned folder
     * under filesDir/ota_releases/<tag>_<ts>/ and flips SharedPreferences pointer cleanly.
     */
    static boolean downloadAndApply(Context context, String zipUrl, String tagName) {
        if (context == null || zipUrl == null || zipUrl.trim().isEmpty()) return false;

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
            URL url = new URL(zipUrl);
            conn = (HttpURLConnection) url.openConnection();
            conn.setInstanceFollowRedirects(true);
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(45000);
            conn.setRequestProperty("User-Agent", "DayRhythm-Android/" + GitHubUpdater.getEffectiveLocalVersion(context));

            if (conn.getResponseCode() != 200) {
                deleteRecursively(targetDir);
                return false;
            }

            String canonicalTarget = targetDir.getCanonicalPath() + File.separator;
            try (InputStream rawIn = new BufferedInputStream(conn.getInputStream());
                 ZipInputStream zis = new ZipInputStream(rawIn)) {
                byte[] buffer = new byte[8192];
                ZipEntry entry;
                while ((entry = zis.getNextEntry()) != null) {
                    String name = entry.getName();
                    if (name == null || name.isEmpty()) continue;
                    File outFile = new File(targetDir, name);
                    String canonicalOut = outFile.getCanonicalPath();
                    if (!canonicalOut.startsWith(canonicalTarget)) {
                        continue;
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
                        try (FileOutputStream fos = new FileOutputStream(outFile)) {
                            int len;
                            while ((len = zis.read(buffer)) > 0) {
                                fos.write(buffer, 0, len);
                            }
                        }
                    }
                    zis.closeEntry();
                }
            }

            File indexCheck = new File(targetDir, "index.html");
            if (!indexCheck.exists() || indexCheck.length() < 64) {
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
