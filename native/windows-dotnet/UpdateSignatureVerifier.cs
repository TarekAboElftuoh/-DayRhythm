using System;
using System.IO;
using System.IO.Compression;
using System.Net.Http;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace DayRhythm
{
    /// <summary>
    /// Enforces trusted GitHub release URLs, ECDSA P-256 signed manifest verification,
    /// constant-time SHA-256 file checks, and Zip Slip protection before applying updates.
    /// </summary>
    internal static class UpdateSignatureVerifier
    {
        private const int MaxManifestBytes = 64 * 1024;
        private const int MaxSignatureBytes = 4 * 1024;
        private const int MaxZipEntries = 2000;
        private const long MaxZipEntryBytes = 20L * 1024 * 1024;
        private const long MaxZipTotalBytes = 64L * 1024 * 1024;

        // Same repo under its former name: a release may carry either one around a rename.
        private const string FormerRepo = "TarekAboElftuoh/-DayRhythm";

        /// <summary>
        /// Pinned ECDSA P-256 SubjectPublicKeyInfo (DER Base64) release-signing public keys.
        /// Matches `ota-public.pem` (prime256v1) and `update-manifest.json.sig` (Base64 ASN.1 DER SHA-256).
        /// </summary>
        private static readonly string[] PinnedSpkiPublicKeysBase64 = new[]
        {
            "MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAEMmNY8GUVZC7B5PFeuBLKVi1EoRbyvDCF0LicdEcARgNI6N0wzpueqCBO5xBi1GAJWlJSoJPImqbqbY3m7M7rrA=="
        };

        internal static bool IsTrustedReleaseAssetUrl(string rawUrl, string requiredSuffix)
        {
            if (string.IsNullOrWhiteSpace(rawUrl)) return false;
            if (!Uri.TryCreate(rawUrl.Trim(), UriKind.Absolute, out Uri uri)) return false;
            if (!string.Equals(uri.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)) return false;
            if (!uri.IsDefaultPort || !string.IsNullOrEmpty(uri.UserInfo)) return false;
            if (!string.Equals(uri.Host, "github.com", StringComparison.OrdinalIgnoreCase)) return false;
            if (!string.IsNullOrEmpty(uri.Query) || !string.IsNullOrEmpty(uri.Fragment)) return false;

            string rawPath = uri.AbsolutePath ?? "";
            string lower = rawPath.ToLowerInvariant();
            if (lower.Contains("..") || lower.Contains("\\") || lower.Contains("%2e")
                || lower.Contains("%2f") || lower.Contains("%5c") || lower.Contains("%00"))
                return false;

            string rest = null;
            foreach (string repo in new[] { AppConfig.GithubRepo, FormerRepo })
            {
                string prefix = "/" + repo.ToLowerInvariant() + "/releases/download/";
                if (lower.StartsWith(prefix, StringComparison.Ordinal)) rest = lower.Substring(prefix.Length);
            }
            if (rest == null) return false;
            int slash = rest.IndexOf('/');
            if (slash <= 0 || slash >= rest.Length - 1) return false;
            return string.IsNullOrEmpty(requiredSuffix)
                || rest.EndsWith(requiredSuffix.ToLowerInvariant(), StringComparison.Ordinal);
        }

        internal static string GetAssetFileName(string assetUrl)
        {
            if (string.IsNullOrWhiteSpace(assetUrl)) return "";
            int slash = assetUrl.LastIndexOf('/');
            return slash >= 0 && slash < assetUrl.Length - 1 ? assetUrl.Substring(slash + 1) : "";
        }

        internal static string GetSiblingAssetUrl(string assetUrl, string siblingName)
        {
            if (string.IsNullOrWhiteSpace(assetUrl) || string.IsNullOrWhiteSpace(siblingName)) return "";
            int slash = assetUrl.LastIndexOf('/');
            return slash > 0 ? assetUrl.Substring(0, slash + 1) + siblingName : "";
        }

        internal static async Task<(string Sha256, long Size)> VerifyAndGetExpectedSha256Async(
            HttpClient http,
            string manifestUrl,
            string manifestSigUrl,
            string expectedTag,
            string assetName,
            CancellationToken token)
        {
            if (PinnedSpkiPublicKeysBase64.Length == 0) return default;
            if (string.IsNullOrWhiteSpace(expectedTag) || string.IsNullOrWhiteSpace(assetName)) return default;
            if (!IsTrustedReleaseAssetUrl(manifestUrl, "update-manifest.json")) return default;
            if (!IsTrustedReleaseAssetUrl(manifestSigUrl, "update-manifest.json.sig")) return default;

            try
            {
                byte[] manifestBytes = await DownloadBoundedBytesAsync(http, manifestUrl, MaxManifestBytes, token).ConfigureAwait(false);
                byte[] sigTextBytes = await DownloadBoundedBytesAsync(http, manifestSigUrl, MaxSignatureBytes, token).ConfigureAwait(false);
                if (manifestBytes == null || sigTextBytes == null) return default;

                string sigB64 = Encoding.UTF8.GetString(sigTextBytes).Trim();
                byte[] sigDer = Convert.FromBase64String(sigB64);
                if (!VerifySignatureWithPinnedKeys(manifestBytes, sigDer)) return default;

                using (JsonDocument doc = JsonDocument.Parse(manifestBytes))
                {
                    JsonElement root = doc.RootElement;
                    string tag = root.TryGetProperty("tag", out JsonElement tEl) ? (tEl.GetString() ?? "").Trim() : "";
                    if (!string.Equals(tag, expectedTag.Trim(), StringComparison.OrdinalIgnoreCase)) return default;
                    if (!root.TryGetProperty("assets", out JsonElement assets) || assets.ValueKind != JsonValueKind.Object) return default;
                    if (!assets.TryGetProperty(assetName, out JsonElement entry) || entry.ValueKind != JsonValueKind.Object) return default;
                    string sha = entry.TryGetProperty("sha256", out JsonElement sEl) ? (sEl.GetString() ?? "").Trim().ToLowerInvariant() : "";
                    long size = entry.TryGetProperty("size", out JsonElement zEl) && zEl.TryGetInt64(out long z) ? z : 0;
                    return IsValidSha256Hex(sha) && size > 0 ? (sha, size) : default;
                }
            }
            catch
            {
                return default;
            }
        }

        internal static bool VerifyFileSha256(string filePath, string expectedSha256Hex)
        {
            if (string.IsNullOrEmpty(filePath) || !File.Exists(filePath) || !IsValidSha256Hex(expectedSha256Hex))
                return false;
            try
            {
                byte[] expectedBytes = Convert.FromHexString(expectedSha256Hex);
                using (FileStream fs = File.OpenRead(filePath))
                using (SHA256 sha = SHA256.Create())
                {
                    byte[] actualBytes = sha.ComputeHash(fs);
                    return CryptographicOperations.FixedTimeEquals(actualBytes, expectedBytes);
                }
            }
            catch
            {
                return false;
            }
        }

        internal static void ExtractZipSafely(string zipPath, string targetDir)
        {
            Directory.CreateDirectory(targetDir);
            string fullRoot = Path.GetFullPath(targetDir).TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)
                + Path.DirectorySeparatorChar;
            int entries = 0;
            long totalBytes = 0;
            byte[] buf = new byte[8192];

            using (ZipArchive archive = ZipFile.OpenRead(zipPath))
            {
                foreach (ZipArchiveEntry entry in archive.Entries)
                {
                    if (++entries > MaxZipEntries) throw new InvalidDataException("Too many zip entries");
                    string destPath = Path.GetFullPath(Path.Combine(targetDir, entry.FullName));
                    if (!destPath.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase))
                        throw new InvalidDataException("Zip Slip detected");
                    if (string.IsNullOrEmpty(entry.Name))
                    {
                        Directory.CreateDirectory(destPath);
                        continue;
                    }
                    string parent = Path.GetDirectoryName(destPath);
                    if (!string.IsNullOrEmpty(parent)) Directory.CreateDirectory(parent);

                    long entryBytes = 0;
                    using (Stream src = entry.Open())
                    using (FileStream dst = new FileStream(destPath, FileMode.Create, FileAccess.Write, FileShare.None))
                    {
                        int n;
                        while ((n = src.Read(buf, 0, buf.Length)) > 0)
                        {
                            entryBytes += n;
                            totalBytes += n;
                            if (entryBytes > MaxZipEntryBytes || totalBytes > MaxZipTotalBytes)
                                throw new InvalidDataException("Zip size limit exceeded");
                            dst.Write(buf, 0, n);
                        }
                    }
                }
            }
        }

        private static bool VerifySignatureWithPinnedKeys(byte[] data, byte[] derSignature)
        {
            foreach (string keyB64 in PinnedSpkiPublicKeysBase64)
            {
                if (string.IsNullOrWhiteSpace(keyB64)) continue;
                try
                {
                    using (ECDsa ecdsa = ECDsa.Create())
                    {
                        ecdsa.ImportSubjectPublicKeyInfo(Convert.FromBase64String(keyB64.Trim()), out _);
                        if (ecdsa.VerifyData(data, derSignature, HashAlgorithmName.SHA256, DSASignatureFormat.Rfc3279DerSequence))
                            return true;
                    }
                }
                catch
                {
                    // Try next pinned key
                }
            }
            return false;
        }

        private static async Task<byte[]> DownloadBoundedBytesAsync(HttpClient http, string url, int maxBytes, CancellationToken token)
        {
            using (HttpResponseMessage resp = await http.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, token).ConfigureAwait(false))
            {
                if (!resp.IsSuccessStatusCode) return null;
                using (Stream src = await resp.Content.ReadAsStreamAsync(token).ConfigureAwait(false))
                using (MemoryStream ms = new MemoryStream())
                {
                    byte[] buf = new byte[4096];
                    int n;
                    while ((n = await src.ReadAsync(buf, 0, buf.Length, token).ConfigureAwait(false)) > 0)
                    {
                        if (ms.Length + n > maxBytes) return null;
                        ms.Write(buf, 0, n);
                    }
                    return ms.ToArray();
                }
            }
        }

        private static bool IsValidSha256Hex(string s)
        {
            if (string.IsNullOrEmpty(s) || s.Length != 64) return false;
            foreach (char c in s)
            {
                bool hex = (c >= '0' && c <= '9') || (c >= 'a' && c <= 'f') || (c >= 'A' && c <= 'F');
                if (!hex) return false;
            }
            return true;
        }
    }
}
