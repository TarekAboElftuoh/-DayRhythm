package app.dayrhythm.mobile;

import android.content.Context;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;

final class AiPackManifest {
    private static final String ASSET_NAME = "ai-packs.json";
    private static final Pattern SHA256_RE = Pattern.compile("^[0-9a-f]{64}$");
    private static final Pattern OWN_RELEASE_RE = Pattern.compile(
            "^https://github\\.com/TarekAboElftuoh/-DayRhythm/releases/download/ai-models-[^/]+/[^/]+$");
    private static final Pattern HF_PINNED_RE = Pattern.compile(
            "^https://huggingface\\.co/[^/]+/[^/]+/resolve/[0-9a-f]{7,40}/.+$");

    private static volatile AiPackManifest cached;

    static final class PackFile {
        final String name;
        final String url;
        final long bytes;
        final String sha256;
        final boolean unzip;

        PackFile(String name, String url, long bytes, String sha256, boolean unzip) {
            this.name = name;
            this.url = url;
            this.bytes = bytes;
            this.sha256 = sha256;
            this.unzip = unzip;
        }

        boolean isValid() {
            if (name.isEmpty() || name.contains("..") || name.contains("/") || name.contains("\\")) return false;
            if (bytes <= 0 || !SHA256_RE.matcher(sha256).matches()) return false;
            return isAllowedUrl(url);
        }
    }

    static final class Pack {
        final String packId;
        final String slot;
        final String version;
        final boolean comingSoon;
        final boolean candidate;
        final List<String> platforms;
        final List<String> requires;
        final List<PackFile> files;
        final JSONObject llm;

        Pack(String packId, String slot, String version, boolean comingSoon, boolean candidate,
             List<String> platforms, List<String> requires, List<PackFile> files, JSONObject llm) {
            this.packId = packId;
            this.slot = slot;
            this.version = version;
            this.comingSoon = comingSoon;
            this.candidate = candidate;
            this.platforms = platforms;
            this.requires = requires;
            this.files = files;
            this.llm = llm;
        }

        boolean appliesToAndroid() {
            return platforms.isEmpty() || platforms.contains("android");
        }

        boolean isRuntime() {
            return "runtime".equals(slot);
        }

        boolean isDownloadable() {
            if (comingSoon || !appliesToAndroid() || files.isEmpty()) return false;
            for (PackFile f : files) {
                if (!f.isValid()) return false;
            }
            return true;
        }

        long totalBytes() {
            long sum = 0L;
            for (PackFile f : files) sum += Math.max(0L, f.bytes);
            return sum;
        }
    }

    private final Map<String, Pack> byId;
    private final List<Pack> ordered;

    private AiPackManifest(List<Pack> packs) {
        Map<String, Pack> map = new LinkedHashMap<>();
        for (Pack p : packs) map.put(p.packId, p);
        this.byId = Collections.unmodifiableMap(map);
        this.ordered = Collections.unmodifiableList(packs);
    }

    static boolean isAllowedUrl(String url) {
        return url != null && (OWN_RELEASE_RE.matcher(url).matches() || HF_PINNED_RE.matcher(url).matches());
    }

    static AiPackManifest load(Context context) {
        AiPackManifest local = cached;
        if (local != null) return local;
        synchronized (AiPackManifest.class) {
            if (cached != null) return cached;
            cached = parseFromAssets(context.getApplicationContext());
            return cached;
        }
    }

    Pack find(String packId) {
        return packId == null ? null : byId.get(packId);
    }

    List<Pack> visiblePacks() {
        List<Pack> out = new ArrayList<>();
        for (Pack p : ordered) {
            if (!p.candidate && !p.isRuntime() && p.appliesToAndroid()) out.add(p);
        }
        return out;
    }

    List<Pack> requiredForAndroid(Pack pack) {
        List<Pack> out = new ArrayList<>();
        for (String reqId : pack.requires) {
            Pack req = byId.get(reqId);
            if (req != null && req.appliesToAndroid()) out.add(req);
        }
        return out;
    }

    private static AiPackManifest parseFromAssets(Context context) {
        List<Pack> packs = new ArrayList<>();
        try (InputStream in = context.getAssets().open(ASSET_NAME)) {
            ByteArrayOutputStream buf = new ByteArrayOutputStream();
            byte[] chunk = new byte[4096];
            int n;
            while ((n = in.read(chunk)) > 0) buf.write(chunk, 0, n);
            JSONObject root = new JSONObject(buf.toString(StandardCharsets.UTF_8.name()));
            JSONArray arr = root.optJSONArray("packs");
            if (arr != null) {
                for (int i = 0; i < arr.length(); i++) {
                    JSONObject o = arr.optJSONObject(i);
                    if (o == null) continue;
                    packs.add(parsePack(o));
                }
            }
        } catch (Exception ignored) {
            // Return empty manifest if asset is unavailable.
        }
        return new AiPackManifest(packs);
    }

    private static Pack parsePack(JSONObject o) {
        List<String> platforms = readStringList(o.optJSONArray("platforms"));
        List<String> requires = readStringList(o.optJSONArray("requires"));
        List<PackFile> files = new ArrayList<>();
        JSONArray fArr = o.optJSONArray("files");
        if (fArr != null) {
            for (int i = 0; i < fArr.length(); i++) {
                JSONObject f = fArr.optJSONObject(i);
                if (f == null) continue;
                files.add(new PackFile(
                        f.optString("name", ""),
                        f.optString("url", ""),
                        f.optLong("bytes", 0L),
                        f.optString("sha256", "").toLowerCase(),
                        f.optBoolean("unzip", false)
                ));
            }
        }
        return new Pack(
                o.optString("packId", ""),
                o.optString("slot", ""),
                o.optString("version", ""),
                o.optBoolean("comingSoon", false),
                o.optBoolean("candidate", false),
                platforms,
                requires,
                Collections.unmodifiableList(files),
                o.optJSONObject("llm")
        );
    }

    private static List<String> readStringList(JSONArray arr) {
        if (arr == null || arr.length() == 0) return Collections.emptyList();
        List<String> list = new ArrayList<>(arr.length());
        for (int i = 0; i < arr.length(); i++) {
            String v = arr.optString(i, "");
            if (!v.isEmpty()) list.add(v);
        }
        return Collections.unmodifiableList(list);
    }
}
