using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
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
        public string WebOtaZipUrl { get; set; } = "";
        public string HtmlUrl { get; set; } = "";
        public bool RequiresNativeUpdate { get; set; }
    }

    internal sealed partial class BackgroundServices
    {
        public ReleaseUpdateInfo LatestUpdate { get; private set; }

        private async Task RunPeriodicUpdateLoopAsync(CancellationToken token)
        {
            await CheckForUpdateAsync(notifyCallback: true, token: token).ConfigureAwait(false);
            while (!token.IsCancellationRequested)
            {
                try
                {
                    await Task.Delay(TimeSpan.FromMinutes(30), token).ConfigureAwait(false);
                }
                catch
                {
                    break;
                }
                await CheckForUpdateAsync(notifyCallback: true, token: token).ConfigureAwait(false);
            }
        }

        public async Task<ReleaseUpdateInfo> CheckForUpdateAsync(bool notifyCallback = true, CancellationToken token = default)
        {
            string repo = AppConfig.GetGithubRepo();
            if (string.IsNullOrEmpty(repo) || !repo.Contains('/')) return null;

            try
            {
                string url = $"https://api.github.com/repos/{repo}/releases/latest";
                using (HttpResponseMessage resp = await _http.GetAsync(url, token).ConfigureAwait(false))
                {
                    if (!resp.IsSuccessStatusCode) return null;
                    string json = await resp.Content.ReadAsStringAsync(token).ConfigureAwait(false);
                    using (JsonDocument doc = JsonDocument.Parse(json))
                    {
                        JsonElement root = doc.RootElement;
                        string tag = root.TryGetProperty("tag_name", out JsonElement tEl) ? (tEl.GetString() ?? "").Trim() : "";
                        string htmlUrl = root.TryGetProperty("html_url", out JsonElement hEl) ? (hEl.GetString() ?? "").Trim() : "";
                        string downloadUrl = "";
                        string webOtaZipUrl = "";
                        string nativeMetaUrl = "";

                        if (root.TryGetProperty("assets", out JsonElement assets) && assets.ValueKind == JsonValueKind.Array)
                        {
                            string fallbackExe = "";
                            foreach (JsonElement asset in assets.EnumerateArray())
                            {
                                string name = asset.TryGetProperty("name", out JsonElement nEl) ? (nEl.GetString() ?? "") : "";
                                string dl = asset.TryGetProperty("browser_download_url", out JsonElement dEl) ? (dEl.GetString() ?? "") : "";
                                if (name.Equals("windows-native.json", StringComparison.OrdinalIgnoreCase))
                                {
                                    nativeMetaUrl = dl;
                                    continue;
                                }
                                if (name.Equals("dayrhythm-web-ota.zip", StringComparison.OrdinalIgnoreCase))
                                {
                                    webOtaZipUrl = dl;
                                    continue;
                                }
                                if (name.EndsWith("Setup.exe", StringComparison.OrdinalIgnoreCase))
                                {
                                    downloadUrl = dl;
                                }
                                else if (string.IsNullOrEmpty(fallbackExe) && name.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
                                {
                                    fallbackExe = dl;
                                }
                            }
                            if (string.IsNullOrEmpty(downloadUrl)) downloadUrl = fallbackExe;
                        }

                        if (string.IsNullOrEmpty(tag)) return null;
                        string remoteVer = tag.TrimStart('v', 'V');
                        (string remoteNativeVer, string remoteNativeRev) = await FetchWindowsNativeMetaAsync(nativeMetaUrl, remoteVer, token).ConfigureAwait(false);
                        string localRev = AppConfig.GetNativeRev();
                        string localAssemblyVer = AppConfig.GetVersionString();
                        bool requiresNativeUpdate = !string.IsNullOrEmpty(remoteNativeRev) && !string.IsNullOrEmpty(localRev)
                            ? !string.Equals(localRev, remoteNativeRev, StringComparison.OrdinalIgnoreCase) && IsVersionNewer(remoteNativeVer, localAssemblyVer)
                            : IsVersionNewer(remoteNativeVer, localAssemblyVer);
                        if (!requiresNativeUpdate && !IsVersionNewer(remoteVer, GetEffectiveLocalVersion()))
                        {
                            return null;
                        }

                        ReleaseUpdateInfo info = new ReleaseUpdateInfo
                        {
                            Tag = tag,
                            Version = remoteVer,
                            DownloadUrl = string.IsNullOrEmpty(downloadUrl) ? htmlUrl : downloadUrl,
                            WebOtaZipUrl = webOtaZipUrl,
                            HtmlUrl = htmlUrl,
                            RequiresNativeUpdate = requiresNativeUpdate,
                        };
                        LatestUpdate = info;
                        if (notifyCallback)
                        {
                            _onUpdateAvailable?.Invoke(info);
                        }
                        return info;
                    }
                }
            }
            catch
            {
                return null;
            }
        }

        /// <summary>
        /// Lock-free atomic Web OTA update: extracts to a brand-new versioned folder under ota_releases/
        /// so WebView2 file locks NEVER cause update failure! Returns the new active www directory path.
        /// </summary>
        public async Task<string> ApplyWebOtaUpdateAsync(ReleaseUpdateInfo info)
        {
            if (info == null || string.IsNullOrWhiteSpace(info.WebOtaZipUrl)) return null;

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

                using (HttpClient dlClient = new HttpClient { Timeout = TimeSpan.FromMinutes(2) })
                {
                    dlClient.DefaultRequestHeaders.UserAgent.ParseAdd("DayRhythm-Windows/" + GetEffectiveLocalVersion());
                    using (HttpResponseMessage resp = await dlClient.GetAsync(info.WebOtaZipUrl, HttpCompletionOption.ResponseHeadersRead).ConfigureAwait(false))
                    {
                        resp.EnsureSuccessStatusCode();
                        using (Stream src = await resp.Content.ReadAsStreamAsync().ConfigureAwait(false))
                        using (FileStream dst = new FileStream(tmpZip, FileMode.Create, FileAccess.Write, FileShare.None))
                        {
                            await src.CopyToAsync(dst).ConfigureAwait(false);
                        }
                    }
                }

                ZipFile.ExtractToDirectory(tmpZip, targetDir, true);
                if (!File.Exists(Path.Combine(targetDir, "index.html")))
                {
                    try { Directory.Delete(targetDir, true); } catch (Exception ex) { Debug.WriteLine("[BackgroundServices] invalid OTA folder delete failed: " + ex.Message); }
                    return null;
                }

                // Atomically switch pointer to the new versioned folder (zero Directory.Move conflicts!)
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
            if (info == null || string.IsNullOrWhiteSpace(info.DownloadUrl)) return false;

            if (!info.DownloadUrl.EndsWith(".exe", StringComparison.OrdinalIgnoreCase))
            {
                Process.Start(new ProcessStartInfo { FileName = info.DownloadUrl, UseShellExecute = true });
                return true;
            }

            try
            {
                string safeTag = SanitizePathSegment(info.Tag);
                string targetFile = Path.Combine(Path.GetTempPath(), $"DayRhythm-Setup-{safeTag}.exe");
                using (HttpClient dlClient = new HttpClient { Timeout = TimeSpan.FromMinutes(5) })
                {
                    dlClient.DefaultRequestHeaders.UserAgent.ParseAdd("DayRhythm-Windows/" + AppConfig.GetVersionString());
                    using (HttpResponseMessage resp = await dlClient.GetAsync(info.DownloadUrl, HttpCompletionOption.ResponseHeadersRead).ConfigureAwait(false))
                    {
                        resp.EnsureSuccessStatusCode();
                        using (Stream src = await resp.Content.ReadAsStreamAsync().ConfigureAwait(false))
                        using (FileStream dst = new FileStream(targetFile, FileMode.Create, FileAccess.Write, FileShare.None))
                        {
                            await src.CopyToAsync(dst).ConfigureAwait(false);
                        }
                    }
                }

                Process.Start(new ProcessStartInfo
                {
                    FileName = targetFile,
                    Arguments = "/VERYSILENT /SUPPRESSMSGBOXES /NORESTART /CLOSEAPPLICATIONS /RESTARTAPPLICATIONS",
                    UseShellExecute = true,
                });
                return true;
            }
            catch
            {
                try
                {
                    Process.Start(new ProcessStartInfo { FileName = info.DownloadUrl, UseShellExecute = true });
                    return true;
                }
                catch
                {
                    return false;
                }
            }
        }
    }
}
