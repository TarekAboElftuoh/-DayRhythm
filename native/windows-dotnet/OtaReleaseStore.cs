using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net.Http;
using System.Net.NetworkInformation;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Win32;

namespace DayRhythm
{
    internal sealed partial class BackgroundServices
    {
        public static string GetOtaReleasesRoot()
        {
            return Path.Combine(AppConfig.GetDataDir(), "ota_releases");
        }

        public static string GetActiveReleasePointerFile()
        {
            return Path.Combine(AppConfig.GetDataDir(), "ota_active_release.txt");
        }

        public static string GetOtaVersionFile()
        {
            return Path.Combine(AppConfig.GetDataDir(), "ota_version.txt");
        }

        /// <summary>
        /// Resolves the currently active versioned OTA folder (never locked during updates!).
        /// Falls back to legacy ota_www if present.
        /// </summary>
        public static string GetOtaWwwDir()
        {
            try
            {
                string ptrFile = GetActiveReleasePointerFile();
                if (File.Exists(ptrFile))
                {
                    string folderName = File.ReadAllText(ptrFile).Trim();
                    if (!string.IsNullOrEmpty(folderName))
                    {
                        string candidate = Path.Combine(GetOtaReleasesRoot(), folderName);
                        if (File.Exists(Path.Combine(candidate, "index.html")))
                        {
                            return candidate;
                        }
                    }
                }
            }
            catch
            {
                // fallback below
            }
            return Path.Combine(AppConfig.GetDataDir(), "ota_www");
        }

        public static bool HasNewerOtaVersion()
        {
            string baseVer = AppConfig.GetVersionString();
            try
            {
                string verFile = GetOtaVersionFile();
                string otaIndex = Path.Combine(GetOtaWwwDir(), "index.html");
                if (File.Exists(verFile) && File.Exists(otaIndex))
                {
                    string otaVer = File.ReadAllText(verFile).Trim().TrimStart('v', 'V');
                    return !string.IsNullOrEmpty(otaVer) && IsVersionNewer(otaVer, baseVer);
                }
            }
            catch (Exception ex) { Debug.WriteLine("[BackgroundServices] OTA version check failed: " + ex.Message); }
            return false;
        }

        /// <summary>
        /// Cleans stale versioned OTA folders safely on startup before WebView2 opens any handles.
        /// </summary>
        public static void CleanupOldOtaReleases()
        {
            try
            {
                string root = GetOtaReleasesRoot();
                if (!HasNewerOtaVersion())
                {
                    if (Directory.Exists(root))
                    {
                        foreach (string sub in Directory.GetDirectories(root))
                        {
                            try { Directory.Delete(sub, true); } catch (Exception ex) { Debug.WriteLine("[BackgroundServices] stale OTA folder delete failed: " + ex.Message); }
                        }
                    }
                    string ptrFile = GetActiveReleasePointerFile();
                    if (File.Exists(ptrFile)) try { File.Delete(ptrFile); } catch (Exception ex) { Debug.WriteLine("[BackgroundServices] OTA pointer file delete failed: " + ex.Message); }
                    string verFile = GetOtaVersionFile();
                    if (File.Exists(verFile)) try { File.Delete(verFile); } catch (Exception ex) { Debug.WriteLine("[BackgroundServices] OTA version file delete failed: " + ex.Message); }
                    return;
                }

                if (!Directory.Exists(root)) return;
                string activeDir = Path.GetFullPath(GetOtaWwwDir());
                foreach (string sub in Directory.GetDirectories(root))
                {
                    if (!string.Equals(Path.GetFullPath(sub), activeDir, StringComparison.OrdinalIgnoreCase))
                    {
                        try { Directory.Delete(sub, true); } catch (Exception ex) { Debug.WriteLine("[BackgroundServices] inactive OTA folder delete failed: " + ex.Message); }
                    }
                }
            }
            catch
            {
                // non-fatal cleanup
            }
        }

        public static string GetEffectiveLocalVersion()
        {
            string baseVer = AppConfig.GetVersionString();
            try
            {
                string verFile = GetOtaVersionFile();
                string otaIndex = Path.Combine(GetOtaWwwDir(), "index.html");
                if (File.Exists(verFile) && File.Exists(otaIndex))
                {
                    string otaVer = File.ReadAllText(verFile).Trim().TrimStart('v', 'V');
                    if (!string.IsNullOrEmpty(otaVer) && IsVersionNewer(otaVer, baseVer))
                    {
                        return otaVer;
                    }
                }
            }
            catch
            {
                // fallback to base version
            }
            return baseVer;
        }

        public static bool IsVersionNewer(string remoteVer, string localVer)
        {
            string[] r = (remoteVer ?? "").TrimStart('v', 'V').Split('.');
            string[] l = (localVer ?? "").TrimStart('v', 'V').Split('.');
            int len = Math.Max(r.Length, l.Length);
            for (int i = 0; i < len; i++)
            {
                int rv = ParseDigits(i < r.Length ? r[i] : "0");
                int lv = ParseDigits(i < l.Length ? l[i] : "0");
                if (rv > lv) return true;
                if (rv < lv) return false;
            }
            return false;
        }

        private static int ParseDigits(string raw)
        {
            StringBuilder sb = new StringBuilder();
            foreach (char c in raw)
            {
                if (char.IsDigit(c)) sb.Append(c);
            }
            return int.TryParse(sb.ToString(), out int val) ? val : 0;
        }

        private async Task<(string nativeVer, string nativeRev)> FetchWindowsNativeMetaAsync(string metaUrl, string fallbackVer, CancellationToken token)
        {
            if (string.IsNullOrEmpty(metaUrl)) return (fallbackVer, "");
            try
            {
                using (HttpResponseMessage resp = await _http.GetAsync(metaUrl, token).ConfigureAwait(false))
                {
                    if (!resp.IsSuccessStatusCode) return (fallbackVer, "");
                    string json = await resp.Content.ReadAsStringAsync(token).ConfigureAwait(false);
                    using (JsonDocument doc = JsonDocument.Parse(json))
                    {
                        JsonElement root = doc.RootElement;
                        string rev = root.TryGetProperty("nativeRev", out JsonElement rEl) ? (rEl.GetString() ?? "").Trim() : "";
                        string ver = root.TryGetProperty("nativeVersion", out JsonElement vEl) ? (vEl.GetString() ?? "").Trim().TrimStart('v', 'V') : "";
                        return (string.IsNullOrEmpty(ver) ? fallbackVer : ver, rev);
                    }
                }
            }
            catch
            {
                return (fallbackVer, "");
            }
        }
    }
}
