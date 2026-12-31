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
                if (!requiresNativeUpdate && (!IsVersionNewer(remoteVer, GetEffectiveLocalVersion()) || IsOtaTagRejected(tag))) return null;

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
            var token = ShutdownToken;
            string manifestUrl = !string.IsNullOrEmpty(info.ManifestUrl) ? info.ManifestUrl : UpdateSignatureVerifier.GetSiblingAssetUrl(info.WebOtaZipUrl, "update-manifest.json");
            string manifestSigUrl = !string.IsNullOrEmpty(info.ManifestSigUrl) ? info.ManifestSigUrl : UpdateSignatureVerifier.GetSiblingAssetUrl(info.WebOtaZipUrl, "update-manifest.json.sig");
            var (expectedSha256, expectedSize) = await UpdateSignatureVerifier.VerifyAndGetExpectedSha256Async(
                _http, manifestUrl, manifestSigUrl, info.Tag, "dayrhythm-web-ota.zip", token).ConfigureAwait(false);
            if (string.IsNullOrEmpty(expectedSha256)) return null;

            string dataDir = AppConfig.GetDataDir();
            string releasesRoot = GetOtaReleasesRoot();
            string safeTag = SanitizePathSegment(string.IsNullOrWhiteSpace(info.Tag) ? info.Version : info.Tag);
            string releaseFolderName = $"{safeTag}_{Guid.NewGuid():N}";
            string targetDir = Path.Combine(releasesRoot, releaseFolderName);
            string tmpZip = Path.Combine(dataDir, $"ota_{releaseFolderName}.zip");
            bool staged = false;

            try
            {
                Directory.CreateDirectory(dataDir);
                Directory.CreateDirectory(releasesRoot);
                await DownloadFileAsync(info.WebOtaZipUrl, tmpZip, expectedSize, TimeSpan.FromMinutes(2), "DayRhythm-Windows/" + GetEffectiveLocalVersion(), token).ConfigureAwait(false);
                if (!UpdateSignatureVerifier.VerifyFileSha256(tmpZip, expectedSha256)) return null;
                UpdateSignatureVerifier.ExtractZipSafely(tmpZip, targetDir);
                if (!IsValidWebBundle(targetDir)) return null;
                if (!StageOta(new OtaRelease(releaseFolderName, info.Version, info.Tag), token)) return null;
                staged = true;
                return targetDir;
            }
            catch (Exception ex)
            {
                Debug.WriteLine("[OTA] Web stage failed: " + ex.Message);
                return null;
            }
            finally
            {
                try { File.Delete(tmpZip); } catch (IOException) { } catch (UnauthorizedAccessException) { }
                if (!staged && Directory.Exists(targetDir)) DeleteUpdateDirectory(targetDir);
            }
        }

        private static async Task DownloadFileAsync(string url, string destPath, long size, TimeSpan timeout, string userAgent, CancellationToken token)
        {
            using var deadline = CancellationTokenSource.CreateLinkedTokenSource(token);
            deadline.CancelAfter(timeout);
            using var dlClient = new HttpClient();
            dlClient.DefaultRequestHeaders.UserAgent.ParseAdd(userAgent);
            using var resp = await dlClient.GetAsync(url, HttpCompletionOption.ResponseHeadersRead, deadline.Token).ConfigureAwait(false);
            resp.EnsureSuccessStatusCode();
            using Stream src = await resp.Content.ReadAsStreamAsync(deadline.Token).ConfigureAwait(false);
            using FileStream dst = new FileStream(destPath, FileMode.CreateNew, FileAccess.Write, FileShare.None);
            await CopyUpToAsync(src, dst, size, deadline.Token).ConfigureAwait(false);
        }

        // Stops at the signed size, so a wrong file cannot fill the disk before the hash check.
        internal static async Task CopyUpToAsync(Stream src, Stream dst, long size, CancellationToken token)
        {
            var buffer = new byte[81920];
            long total = 0;
            for (int n; (n = await src.ReadAsync(buffer, token).ConfigureAwait(false)) > 0; await dst.WriteAsync(buffer.AsMemory(0, n), token).ConfigureAwait(false))
                if ((total += n) > size) throw new InvalidDataException("Download is larger than the signed size");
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

        public async Task<bool> DownloadAndLaunchUpdateAsync(ReleaseUpdateInfo info, Func<bool> quiet = null)
        {
            if (info?.RequiresNativeUpdate != true || !UpdateSignatureVerifier.IsTrustedReleaseAssetUrl(info.DownloadUrl, ".exe")) return false;
            var token = ShutdownToken;
            string assetName = !string.IsNullOrWhiteSpace(info.InstallerAssetName)
                ? info.InstallerAssetName
                : UpdateSignatureVerifier.GetAssetFileName(info.DownloadUrl);
            string manifestUrl = !string.IsNullOrEmpty(info.ManifestUrl) ? info.ManifestUrl : UpdateSignatureVerifier.GetSiblingAssetUrl(info.DownloadUrl, "update-manifest.json");
            string manifestSigUrl = !string.IsNullOrEmpty(info.ManifestSigUrl) ? info.ManifestSigUrl : UpdateSignatureVerifier.GetSiblingAssetUrl(info.DownloadUrl, "update-manifest.json.sig");
            var (expectedSha256, expectedSize) = await UpdateSignatureVerifier.VerifyAndGetExpectedSha256Async(
                _http, manifestUrl, manifestSigUrl, info.Tag, assetName, token).ConfigureAwait(false);
            if (string.IsNullOrEmpty(expectedSha256)) return false;

            string directory = Path.Combine(AppConfig.GetDataDir(), "updates", Guid.NewGuid().ToString("N"));
            string targetFile = Path.Combine(directory, "DayRhythm-Setup.exe");
            bool started = false;
            try
            {
                Directory.CreateDirectory(directory);
                await DownloadFileAsync(info.DownloadUrl, targetFile, expectedSize, TimeSpan.FromMinutes(5), "DayRhythm-Windows/" + AppConfig.GetVersionString(), token).ConfigureAwait(false);
                using var readLock = File.Open(targetFile, FileMode.Open, FileAccess.Read, FileShare.Read);
                if (!UpdateSignatureVerifier.VerifyFileSha256(targetFile, expectedSha256)) return false;
                while (quiet?.Invoke() == false) await Task.Delay(TimeSpan.FromMinutes(1), token).ConfigureAwait(false);
                lock (_recoveryLock)
                {
                    if (_disposed || token.IsCancellationRequested) return false;
                    using var process = Process.Start(new ProcessStartInfo
                    {
                        FileName = targetFile,
                        Arguments = "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /CLOSEAPPLICATIONS",
                        UseShellExecute = false,
                    });
                    started = process != null;
                }
                return started;
            }
            catch (Exception ex)
            {
                Debug.WriteLine("[OTA] Native update failed: " + ex.Message);
                return false;
            }
            finally
            {
                if (!started && Directory.Exists(directory)) DeleteUpdateDirectory(directory);
            }
        }

        private static void DeleteUpdateDirectory(string directory)
        {
            try { Directory.Delete(directory, recursive: true); }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            { Debug.WriteLine("[OTA] Update cleanup failed: " + ex.Message); }
        }
    }
}
