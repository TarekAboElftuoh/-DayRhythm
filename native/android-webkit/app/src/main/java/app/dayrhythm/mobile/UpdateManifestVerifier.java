package app.dayrhythm.mobile;

import android.util.Base64;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.nio.charset.StandardCharsets;
import java.security.KeyFactory;
import java.security.MessageDigest;
import java.security.PublicKey;
import java.security.Signature;
import java.security.spec.X509EncodedKeySpec;
import java.util.Locale;

/**
 * Verifies detached ECDSA P-256 (SHA256withECDSA) signatures on GitHub release update manifests
 * and extracts pinned SHA-256 digests for update payloads. Fails closed when unconfigured.
 */
final class UpdateManifestVerifier {
    private static final int MAX_MANIFEST_BYTES = 64 * 1024;
    private static final int MAX_SIGNATURE_BYTES = 4 * 1024;
    private static final String MANIFEST_NAME = "update-manifest.json";
    private static final String MANIFEST_SIG_NAME = "update-manifest.json.sig";

    /**
     * Pinned ECDSA P-256 X.509 SPKI (DER Base64) release-signing public keys.
     * Matches `ota-public.pem` (prime256v1) and `update-manifest.json.sig` (Base64 ASN.1 DER SHA-256).
     */
    private static final String[] PINNED_SPKI_PUBLIC_KEYS_BASE64 = new String[]{
            "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEMmNY8GUVZC7B5PFeuBLKVi1EoRbyvDCF0LicdEcARgNI6N0wzpueqCBO5xBi1GAJWlJSoJPImqbqbY3m7M7rrA=="
    };

    private UpdateManifestVerifier() {
    }

    static String verifyAssetSha256(String assetUrl, String expectedTag, String userAgent) {
        String assetName = TrustedUpdateUrl.extractAssetName(assetUrl);
        String manifestUrl = TrustedUpdateUrl.siblingAssetUrl(assetUrl, MANIFEST_NAME);
        String manifestSigUrl = TrustedUpdateUrl.siblingAssetUrl(assetUrl, MANIFEST_SIG_NAME);
        String tag = (expectedTag != null && !expectedTag.trim().isEmpty())
                ? expectedTag.trim()
                : TrustedUpdateUrl.extractReleaseTag(assetUrl);
        return verifyAssetSha256(manifestUrl, manifestSigUrl, tag, assetName, userAgent);
    }

    static String verifyAssetSha256(
            String manifestUrl,
            String manifestSigUrl,
            String expectedTag,
            String assetName,
            String userAgent
    ) {
        if (PINNED_SPKI_PUBLIC_KEYS_BASE64.length == 0) return null;
        if (expectedTag == null || expectedTag.trim().isEmpty()) return null;
        if (assetName == null || assetName.trim().isEmpty()) return null;
        if (!TrustedUpdateUrl.isTrustedReleaseAssetUrl(manifestUrl, MANIFEST_NAME)) return null;
        if (!TrustedUpdateUrl.isTrustedReleaseAssetUrl(manifestSigUrl, MANIFEST_SIG_NAME)) return null;

        try {
            byte[] manifestBytes = downloadBoundedBytes(manifestUrl, MANIFEST_NAME, userAgent, MAX_MANIFEST_BYTES);
            byte[] sigTextBytes = downloadBoundedBytes(manifestSigUrl, MANIFEST_SIG_NAME, userAgent, MAX_SIGNATURE_BYTES);
            if (manifestBytes == null || sigTextBytes == null) return null;

            String sigB64 = new String(sigTextBytes, StandardCharsets.UTF_8).trim();
            byte[] sigDer = Base64.decode(sigB64, Base64.DEFAULT);
            if (!verifyWithPinnedKeys(manifestBytes, sigDer)) return null;

            JSONObject root = new JSONObject(new String(manifestBytes, StandardCharsets.UTF_8));
            String tag = root.optString("tag", "").trim();
            if (!tag.equalsIgnoreCase(expectedTag.trim())) return null;

            JSONObject assets = root.optJSONObject("assets");
            JSONObject entry = assets != null ? assets.optJSONObject(assetName.trim()) : null;
            String sha = entry != null ? entry.optString("sha256", "").trim().toLowerCase(Locale.US) : "";
            return isValidSha256Hex(sha) ? sha : null;
        } catch (Exception ignored) {
            return null;
        }
    }

    static boolean matchesFileSha256(File file, String expectedHex) {
        if (file == null || !file.isFile() || !isValidSha256Hex(expectedHex)) return false;
        try (InputStream in = new FileInputStream(file)) {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            byte[] buf = new byte[16 * 1024];
            int n;
            while ((n = in.read(buf)) > 0) {
                md.update(buf, 0, n);
            }
            return matchesSha256Bytes(md.digest(), expectedHex);
        } catch (Exception ignored) {
            return false;
        }
    }

    static boolean matchesSha256Bytes(byte[] actual, String expectedHex) {
        if (actual == null || !isValidSha256Hex(expectedHex)) return false;
        StringBuilder sb = new StringBuilder(64);
        for (byte b : actual) {
            sb.append(String.format(Locale.US, "%02x", b & 0xff));
        }
        return MessageDigest.isEqual(
                sb.toString().getBytes(StandardCharsets.US_ASCII),
                expectedHex.trim().toLowerCase(Locale.US).getBytes(StandardCharsets.US_ASCII)
        );
    }

    static boolean isValidSha256Hex(String value) {
        if (value == null) return false;
        String s = value.trim();
        if (s.length() != 64) return false;
        for (int i = 0; i < s.length(); i++) {
            char c = s.charAt(i);
            boolean hex = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
            if (!hex) return false;
        }
        return true;
    }

    private static boolean verifyWithPinnedKeys(byte[] data, byte[] derSignature) {
        if (derSignature == null || derSignature.length == 0) return false;
        for (String keyB64 : PINNED_SPKI_PUBLIC_KEYS_BASE64) {
            if (keyB64 == null || keyB64.trim().isEmpty()) continue;
            try {
                byte[] spki = Base64.decode(keyB64.trim(), Base64.DEFAULT);
                PublicKey pub = KeyFactory.getInstance("EC").generatePublic(new X509EncodedKeySpec(spki));
                Signature verifier = Signature.getInstance("SHA256withECDSA");
                verifier.initVerify(pub);
                verifier.update(data);
                if (verifier.verify(derSignature)) return true;
            } catch (Exception ignored) {
                // Try next pinned key
            }
        }
        return false;
    }

    private static byte[] downloadBoundedBytes(String url, String suffix, String userAgent, int maxBytes)
            throws IOException {
        HttpURLConnection conn = TrustedUpdateUrl.openTrustedDownload(url, suffix, userAgent, 10000, 15000);
        try {
            if (conn.getResponseCode() != HttpURLConnection.HTTP_OK) return null;
            try (InputStream in = conn.getInputStream(); ByteArrayOutputStream out = new ByteArrayOutputStream()) {
                byte[] buf = new byte[4096];
                int n;
                while ((n = in.read(buf)) > 0) {
                    if (out.size() + n > maxBytes) return null;
                    out.write(buf, 0, n);
                }
                return out.toByteArray();
            }
        } finally {
            conn.disconnect();
        }
    }
}
