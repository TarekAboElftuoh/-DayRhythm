using System;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace DayRhythm
{
    internal sealed class ReleaseUpdateInfo
    {
        public string Tag { get; set; } = "";
        public string Version { get; set; } = "";
        public string DownloadUrl { get; set; } = "";
        public string InstallerAssetName { get; set; } = "";
        public string WebOtaZipUrl { get; set; } = "";
        public string ManifestUrl { get; set; } = "";
        public string ManifestSigUrl { get; set; } = "";
        public string HtmlUrl { get; set; } = "";
        public bool RequiresNativeUpdate { get; set; }
    }

    internal sealed partial class BackgroundServices
    {
        public ReleaseUpdateInfo LatestUpdate { get; private set; }

        public async Task<ReleaseUpdateInfo> CheckForUpdateAsync(bool notifyCallback = true, CancellationToken token = default)
        {
            try
            {
                string url = $"https://api.github.com/repos/{AppConfig.GithubRepo}/releases/latest";
                using HttpResponseMessage resp = await _http.GetAsync(url, token).ConfigureAwait(false);
                if (!resp.IsSuccessStatusCode) return null;
                string json = await resp.Content.ReadAsStringAsync(token).ConfigureAwait(false);
                using JsonDocument doc = JsonDocument.Parse(json);
                JsonElement root = doc.RootElement;
                string tag = root.TryGetProperty("tag_name", out JsonElement tEl) ? (tEl.GetString() ?? "").Trim() : "";
                string htmlUrl = root.TryGetProperty("html_url", out JsonElement hEl) ? (hEl.GetString() ?? "").Trim() : "";
                string downloadUrl = "", installerAssetName = "", webOtaZipUrl = "", nativeMetaUrl = "", manifestUrl = "", manifestSigUrl = "";

                if (root.TryGetProperty("assets", out JsonElement assets) && assets.ValueKind == JsonValueKind.Array)
                {
                    string fallbackExe = "", fallbackExeName = "";
                    foreach (JsonElement asset in assets.EnumerateArray())
                    {
                        string name = asset.TryGetProperty("name", out JsonElement nEl) ? (nEl.GetString() ?? "") : "";
                        string dl = asset.TryGetProperty("browser_download_url", out JsonElement dEl) ? (dEl.GetString() ?? "") : "";
                        if (name.Equals("windows-native.json", StringComparison.OrdinalIgnoreCase) && UpdateSignatureVerifier.IsTrustedReleaseAssetUrl(dl, "windows-native.json"))
                            nativeMetaUrl = dl;
                        else if (name.Equals("update-manifest.json", StringComparison.OrdinalIgnoreCase) && UpdateSignatureVerifier.IsTrustedReleaseAssetUrl(dl, "update-manifest.json"))
                            manifestUrl = dl;
                        else if (name.Equals("update-manifest.json.sig", StringComparison.OrdinalIgnoreCase) && UpdateSignatureVerifier.IsTrustedReleaseAssetUrl(dl, "update-manifest.json.sig"))
                            manifestSigUrl = dl;
                        else if (name.Equals("dayrhythm-web-ota.zip", StringComparison.OrdinalIgnoreCase) && UpdateSignatureVerifier.IsTrustedReleaseAssetUrl(dl, ".zip"))
                            webOtaZipUrl = dl;
                        else if (name.EndsWith("Setup.exe", StringComparison.OrdinalIgnoreCase) && UpdateSignatureVerifier.IsTrustedReleaseAssetUrl(dl, ".exe"))
                        {
                            downloadUrl = dl;
                            installerAssetName = name;
                        }
                        else if (string.IsNullOrEmpty(fallbackExe) && name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase) && UpdateSignatureVerifier.IsTrustedReleaseAssetUrl(dl, ".exe"))
                        {
                            fallbackExe = dl;
                            fallbackExeName = name;
                        }
                    }
                    if (string.IsNullOrEmpty(downloadUrl))
                    {
                        downloadUrl = fallbackExe;
                        installerAssetName = fallbackExeName;
                    }
                }

                if (string.IsNullOrEmpty(tag)) return null;
                string remoteVer = tag.TrimStart('v', 'V');
                (string remoteNativeVer, string remoteNativeRev) = await FetchWindowsNativeMetaAsync(nativeMetaUrl, remoteVer, token).ConfigureAwait(false);
                string localRev = AppConfig.GetNativeRev();
                string localAssemblyVer = AppConfig.GetVersionString();
                bool requiresNativeUpdate = !string.IsNullOrEmpty(remoteNativeRev) && !string.IsNullOrEmpty(localRev)
                    ? !string.Equals(localRev, remoteNativeRev, StringComparison.OrdinalIgnoreCase) && IsVersionNewer(remoteNativeVer, localAssemblyVer)
                    : IsVersionNewer(remoteNativeVer, localAssemblyVer);
                if (!requiresNativeUpdate && !IsVersionNewer(remoteVer, GetEffectiveLocalVersion())) return null;

                ReleaseUpdateInfo info = new ReleaseUpdateInfo
                {
                    Tag = tag,
                    Version = remoteVer,
                    DownloadUrl = downloadUrl,
                    InstallerAssetName = installerAssetName,
                    WebOtaZipUrl = webOtaZipUrl,
                    ManifestUrl = manifestUrl,
                    ManifestSigUrl = manifestSigUrl,
                    HtmlUrl = htmlUrl,
                    RequiresNativeUpdate = requiresNativeUpdate,
                };
                LatestUpdate = info;
                if (notifyCallback) _onUpdateAvailable?.Invoke(info);
                return info;
            }
            catch
            {
                return null;
            }
        }

        /// <summary>
        /// Lock-free atomic Web OTA update verified against the release's ECDSA-signed manifest.
        /// Extracts to a new versioned folder under ota_releases/ so WebView2 file locks never fail updates.
        /// </summary>
        public async Task<string> ApplyWebOtaUpdateAsync(ReleaseUpdateInfo info)
        {
            if (info == null || !UpdateSignatureVerifier.IsTrustedReleaseAssetUrl(info.WebOtaZipUrl, ".zip")) return null;
            string manifestUrl = !string.IsNullOrEmpty(info.ManifestUrl) ? info.ManifestUrl : UpdateSignatureVerifier.GetSiblingAssetUrl(info.WebOtaZipUrl, "update-manifest.json");
            string manifestSigUrl = !string.IsNullOrEmpty(info.ManifestSigUrl) ? info.ManifestSigUrl : UpdateSignatureVerifier.GetSiblingAssetUrl(info.WebOtaZipUrl, "update-manifest.json.sig");
            string expectedSha256 = await UpdateSignatureVerifier.VerifyAndGetExpectedSha256Async(
                _http, manifestUrl, manifestSigUrl, info.Tag, "dayrhythm-web-ota.zip", CancellationToken.None).ConfigureAwait(false);
            if (string.IsNullOrEmpty(expectedSha256)) return null;

            string dataDir = AppConfig.GetDataDir();
            string releasesRoot = GetOtaReleasesRoot();
            string safeTag = SanitizePathSegment(string.IsNullOrWhiteSpace(info.Tag) ? info.Version : info.Tag);
            string releaseFolderName = $"{safeTag}_{DateTimeOffset.UtcNow.ToUnixTimeSeconds()}";
            string targetDir = Path.Combine(releasesRoot, releaseFolderName);
            string tmpZip = Path.Combine(dataDir, $"ota_{releaseFolderName}.zip");

            try
            {
                Directory.CreateDirectory(dataDir);
                Directory.CreateDirectory(releasesRoot);
                if (File.Exists(tmpZip)) File.Delete(tmpZip);
                if (Directory.Exists(targetDir)) Directory.Delete(targetDir, true);

                await DownloadFileAsync(info.WebOtaZipUrl, tmpZip, TimeSpan.FromMinutes(2), "DayRhythm-Windows/" + GetEffectiveLocalVersion()).ConfigureAwait(false);
                if (!UpdateSignatureVerifier.VerifyFileSha256(tmpZip, expectedSha256))
                {
                    try { File.Delete(tmpZip); } catch { }
                    return null;
                }
                UpdateSignatureVerifier.ExtractZipSafely(tmpZip, targetDir);
                if (!File.Exists(Path.Combine(targetDir, "index.html")))
                {
                    try { Directory.Delete(targetDir, true); } catch (Exception ex) { Debug.WriteLine("[BackgroundServices] invalid OTA folder delete failed: " + ex.Message); }
                    return null;
                }

                File.WriteAllText(GetActiveReleasePointerFile(), releaseFolderName, Encoding.UTF8);
                File.WriteAllText(GetOtaVersionFile(), info.Version ?? info.Tag.TrimStart('v', 'V'), Encoding.UTF8);
                try { File.Delete(tmpZip); } catch (Exception ex) { Debug.WriteLine("[BackgroundServices] OTA zip delete after install failed: " + ex.Message); }
                return targetDir;
            }
            catch
            {
                try { if (File.Exists(tmpZip)) File.Delete(tmpZip); } catch (Exception ex) { Debug.WriteLine("[BackgroundServices] OTA zip cleanup failed: " + ex.Message); }
                try { if (Directory.Exists(targetDir)) Directory.Delete(targetDir, true); } catch (Exception ex) { Debug.WriteLine("[BackgroundServices] OTA folder cleanup failed: " + ex.Message); }
                return null;
            }
        }

        private static async Task DownloadFileAsync(string url, string destPath, TimeSpan timeout, string userAgent)
        {
            using HttpClient dlClient = new HttpClient { Timeout = timeout };
            dlClient.DefaultRequestHeaders.UserAgent.ParseAdd(userAgent);
            using HttpResponseMessage resp = await dlClient.GetAsync(url, HttpCompletionOption.ResponseHeadersRead).ConfigureAwait(false);
            resp.EnsureSuccessStatusCode();
            using Stream src = await resp.Content.ReadAsStreamAsync().ConfigureAwait(false);
            using FileStream dst = new FileStream(destPath, FileMode.Create, FileAccess.Write, FileShare.None);
            await src.CopyToAsync(dst).ConfigureAwait(false);
        }

        private static string SanitizePathSegment(string raw)
        {
            StringBuilder sb = new StringBuilder();
            foreach (char c in raw ?? "rel")
            {
                if (char.IsLetterOrDigit(c) || c == '.' || c == '-' || c == '_') sb.Append(c);
            }
            return sb.Length > 0 ? sb.ToString() : "rel";
        }

        public async Task<bool> DownloadAndLaunchUpdateAsync(ReleaseUpdateInfo info)
        {
            if (info == null || !UpdateSignatureVerifier.IsTrustedReleaseAssetUrl(info.DownloadUrl, ".exe")) return false;
            string assetName = !string.IsNullOrWhiteSpace(info.InstallerAssetName)
                ? info.InstallerAssetName
                : UpdateSignatureVerifier.GetAssetFileName(info.DownloadUrl);
            string manifestUrl = !string.IsNullOrEmpty(info.ManifestUrl) ? info.ManifestUrl : UpdateSignatureVerifier.GetSiblingAssetUrl(info.DownloadUrl, "update-manifest.json");
            string manifestSigUrl = !string.IsNullOrEmpty(info.ManifestSigUrl) ? info.ManifestSigUrl : UpdateSignatureVerifier.GetSiblingAssetUrl(info.DownloadUrl, "update-manifest.json.sig");
            string expectedSha256 = await UpdateSignatureVerifier.VerifyAndGetExpectedSha256Async(
                _http, manifestUrl, manifestSigUrl, info.Tag, assetName, CancellationToken.None).ConfigureAwait(false);
            if (string.IsNullOrEmpty(expectedSha256)) return false;

            string safeTag = SanitizePathSegment(info.Tag);
            string targetFile = Path.Combine(Path.GetTempPath(), $"DayRhythm-Setup-{safeTag}.exe");
            try
            {
                await DownloadFileAsync(info.DownloadUrl, targetFile, TimeSpan.FromMinutes(5), "DayRhythm-Windows/" + AppConfig.GetVersionString()).ConfigureAwait(false);
                if (!UpdateSignatureVerifier.VerifyFileSha256(targetFile, expectedSha256))
                {
                    try { File.Delete(targetFile); } catch { }
                    return false;
                }

                Process.Start(new ProcessStartInfo
                {
                    FileName = targetFile,
                    Arguments = "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /CLOSEAPPLICATIONS",
                    UseShellExecute = true,
                });
                return true;
            }
            catch
            {
                try { if (File.Exists(targetFile)) File.Delete(targetFile); } catch { }
                return false;
            }
        }
    }
}
