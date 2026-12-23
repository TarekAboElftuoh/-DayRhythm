package app.dayrhythm.mobile;

import android.content.pm.PackageInfo;
import android.content.pm.Signature;

import java.security.MessageDigest;
import java.util.Collections;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;

/**
 * Signing-certificate SHA-256 allowlist and API 28+ rotation-lineage check for APK self-updates.
 * Supports pinning both the current release certificate and a planned next-key slot so future
 * key rotation via APK Signature Scheme v3 lineage does not break in-place self-updates.
 */
final class ApkCertAllowlist {
    /**
     * Current release certificate SHA-256 fingerprint. Must equal the pin in build-apps.yml.
     * The certificate before it leaked with its key in public git history: never list it again.
     */
    static final String CURRENT_CERT_SHA256 =
            "9bddfd964fadbe91b6e1ba46475fad231a8920b68b1319b0ff2d944d02dc11b3";

    /**
     * Planned next-key slot for future key rotation. Populate with the new release certificate's
     * lowercase 64-char SHA-256 hex, and ship that build, BEFORE rotating the signing key.
     */
    static final String NEXT_CERT_SHA256 = "";

    private ApkCertAllowlist() {
    }

    static Set<String> pinnedSha256Allowlist() {
        Set<String> allowed = new HashSet<>();
        addIfValid(allowed, CURRENT_CERT_SHA256);
        addIfValid(allowed, NEXT_CERT_SHA256);
        return Collections.unmodifiableSet(allowed);
    }

    /**
     * Returns true only when every active signer of {@code archive} is in the pinned allowlist AND
     * either matches the installed app's signers or carries a valid signing-certificate lineage
     * containing all installed signers (for key rotation).
     */
    static boolean isAllowedUpgrade(PackageInfo installed, PackageInfo archive, boolean modern) {
        Set<String> allowlist = pinnedSha256Allowlist();
        Set<String> installedSigners = extractActiveSignerSha256s(installed, modern);
        Set<String> archiveSigners = extractActiveSignerSha256s(archive, modern);
        if (allowlist.isEmpty() || installedSigners.isEmpty() || archiveSigners.isEmpty()) {
            return false;
        }
        if (!allowlist.containsAll(archiveSigners)) {
            return false;
        }
        if (archiveSigners.equals(installedSigners)) {
            return true;
        }
        Set<String> archiveLineage = extractLineageSha256s(archive, modern);
        return archiveLineage.containsAll(installedSigners);
    }

    private static Set<String> extractActiveSignerSha256s(PackageInfo info, boolean modern) {
        if (info == null) return Collections.emptySet();
        Signature[] sigs = modern
                ? (info.signingInfo != null ? info.signingInfo.getApkContentsSigners() : null)
                : info.signatures;
        return digestSignatures(sigs);
    }

    private static Set<String> extractLineageSha256s(PackageInfo info, boolean modern) {
        Set<String> out = new HashSet<>(extractActiveSignerSha256s(info, modern));
        if (modern && info != null && info.signingInfo != null && info.signingInfo.hasPastSigningCertificates()) {
            out.addAll(digestSignatures(info.signingInfo.getSigningCertificateHistory()));
        }
        return out;
    }

    private static Set<String> digestSignatures(Signature[] sigs) {
        Set<String> out = new HashSet<>();
        if (sigs == null) return out;
        try {
            MessageDigest md = MessageDigest.getInstance("SHA-256");
            for (Signature s : sigs) {
                if (s == null) continue;
                byte[] digest = md.digest(s.toByteArray());
                StringBuilder sb = new StringBuilder(64);
                for (byte b : digest) sb.append(String.format(Locale.US, "%02x", b & 0xff));
                out.add(sb.toString());
            }
        } catch (Exception ignored) {
            return Collections.emptySet();
        }
        return out;
    }

    private static void addIfValid(Set<String> target, String hex) {
        if (hex == null) return;
        String clean = hex.replace(":", "").replace(" ", "").trim().toLowerCase(Locale.US);
        if (UpdateManifestVerifier.isValidSha256Hex(clean)) {
            target.add(clean);
        }
    }
}
