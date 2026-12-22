package app.dayrhythm.mobile;

import android.content.Context;
import android.os.StatFs;

import org.json.JSONException;
import org.json.JSONObject;

import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;

final class AiPackStore {
    private static final String ROOT_DIR = "ai-models";
    private static final String READY_MARKER = "ready.json";
    private static final double SPACE_HEADROOM_FACTOR = 1.2;

    private AiPackStore() {}

    static File rootDir(Context context) {
        File dir = new File(context.getNoBackupFilesDir(), ROOT_DIR);
        if (!dir.exists()) dir.mkdirs();
        return dir;
    }

    static File packRootDir(Context context, String packId) {
        return new File(rootDir(context), packId);
    }

    static File packVersionDir(Context context, AiPackManifest.Pack pack) {
        return new File(packRootDir(context, pack.packId), pack.version);
    }

    static File finalFile(Context context, AiPackManifest.Pack pack, AiPackManifest.PackFile file) {
        return new File(packVersionDir(context, pack), file.name);
    }

    static File partFile(Context context, AiPackManifest.Pack pack, AiPackManifest.PackFile file) {
        return new File(packVersionDir(context, pack), file.name + ".part");
    }

    static File readyFile(Context context, AiPackManifest.Pack pack) {
        return new File(packVersionDir(context, pack), READY_MARKER);
    }

    static boolean isReady(Context context, AiPackManifest.Pack pack) {
        if (!pack.isDownloadable()) return false;
        if (!readyFile(context, pack).isFile()) return false;
        for (AiPackManifest.PackFile f : pack.files) {
            if (!finalFile(context, pack, f).isFile()) return false;
        }
        return true;
    }

    static long bytesDone(Context context, AiPackManifest.Pack pack) {
        long done = 0L;
        for (AiPackManifest.PackFile f : pack.files) {
            File fin = finalFile(context, pack, f);
            if (fin.isFile()) {
                done += fin.length();
            } else {
                File part = partFile(context, pack, f);
                if (part.isFile()) done += part.length();
            }
        }
        return done;
    }

    static long installedBytes(Context context, AiPackManifest.Pack pack) {
        if (!isReady(context, pack)) return 0L;
        long total = 0L;
        for (AiPackManifest.PackFile f : pack.files) {
            File fin = finalFile(context, pack, f);
            if (fin.isFile()) total += fin.length();
        }
        return total;
    }

    static boolean hasPartFiles(Context context, AiPackManifest.Pack pack) {
        for (AiPackManifest.PackFile f : pack.files) {
            File part = partFile(context, pack, f);
            if (part.isFile() && part.length() > 0L) return true;
        }
        return false;
    }

    static long availableDiskBytes(Context context) {
        try {
            StatFs stats = new StatFs(rootDir(context).getAbsolutePath());
            return stats.getAvailableBytes();
        } catch (Exception ignored) {
            return -1L;
        }
    }

    static boolean hasEnoughSpace(Context context, long remainingBytes) {
        if (remainingBytes <= 0L) return true;
        long avail = availableDiskBytes(context);
        if (avail < 0L) return true;
        long required = (long) Math.ceil(remainingBytes * SPACE_HEADROOM_FACTOR);
        return avail >= required;
    }

    static boolean verifyFileSha256(File file, String expectedHex) {
        if (!file.isFile() || expectedHex == null || expectedHex.length() != 64) return false;
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] buf = new byte[65536];
            try (FileInputStream in = new FileInputStream(file)) {
                int n;
                while ((n = in.read(buf)) > 0) md.update(buf, 0, n);
            }
            byte[] actual = md.digest();
            byte[] expected = hexToBytes(expectedHex);
            return expected != null && MessageDigest.isEqual(actual, expected);
        } catch (IOException | NoSuchAlgorithmException ignored) {
            return false;
        }
    }

    static boolean verifyPack(Context context, AiPackManifest.Pack pack) {
        if (!pack.isDownloadable()) return false;
        for (AiPackManifest.PackFile f : pack.files) {
            if (!verifyFileSha256(finalFile(context, pack, f), f.sha256)) {
                readyFile(context, pack).delete();
                return false;
            }
        }
        return true;
    }

    static void writeReadyMarker(Context context, AiPackManifest.Pack pack) throws IOException {
        File dir = packVersionDir(context, pack);
        if (!dir.exists() && !dir.mkdirs()) throw new IOException("mkdir failed");
        File tmp = new File(dir, READY_MARKER + ".tmp");
        JSONObject meta = new JSONObject();
        try {
            meta.put("packId", pack.packId);
            meta.put("version", pack.version);
            meta.put("verifiedAtMs", System.currentTimeMillis());
        } catch (JSONException e) {
            throw new IOException(e);
        }
        try (FileOutputStream fos = new FileOutputStream(tmp)) {
            fos.write(meta.toString().getBytes(StandardCharsets.UTF_8));
            fos.flush();
            fos.getFD().sync();
        }
        File target = readyFile(context, pack);
        if (target.exists()) target.delete();
        if (!tmp.renameTo(target)) throw new IOException("rename ready.json failed");
    }

    static void deletePack(Context context, String packId) {
        if (packId == null || packId.isEmpty() || packId.contains("..") || packId.contains("/")) return;
        deleteRecursive(packRootDir(context, packId));
    }

    static JSONObject buildStatusJson(
            AiPackManifest.Pack pack, String state, long bytesDone,
            long bytesTotal, long installedBytes, String errorCode) {
        JSONObject o = new JSONObject();
        try {
            o.put("packId", pack.packId);
            o.put("version", pack.version);
            o.put("state", state);
            o.put("bytesDone", Math.max(0L, bytesDone));
            o.put("bytesTotal", Math.max(0L, bytesTotal));
            o.put("installedBytes", Math.max(0L, installedBytes));
            if (errorCode != null && !errorCode.isEmpty()) o.put("errorCode", errorCode);
        } catch (JSONException ignored) {
            // Unreachable for primitive fields.
        }
        return o;
    }

    private static void deleteRecursive(File f) {
        if (!f.exists()) return;
        File[] children = f.listFiles();
        if (children != null) {
            for (File c : children) deleteRecursive(c);
        }
        f.delete();
    }

    private static byte[] hexToBytes(String hex) {
        if (hex.length() != 64) return null;
        byte[] out = new byte[32];
        for (int i = 0; i < 32; i++) {
            int hi = Character.digit(hex.charAt(i * 2), 16);
            int lo = Character.digit(hex.charAt(i * 2 + 1), 16);
            if (hi < 0 || lo < 0) return null;
            out[i] = (byte) ((hi << 4) | lo);
        }
        return out;
    }
}
