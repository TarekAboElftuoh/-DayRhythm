using System;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;

namespace DayRhythm
{
    internal sealed partial class BackgroundServices
    {
        internal sealed record OtaRelease(string Folder, string Version, string Tag)
        {
            internal string DirectoryPath => Folder == "" ? Path.Combine(AppConfig.GetDataDir(), "ota_www")
                : Path.Combine(GetOtaReleasesRoot(), Folder);
        }

        private sealed record OtaState(OtaRelease Active, OtaRelease Pending, bool BootStarted, string RejectedTag);
        private static readonly object OtaLock = new();
        private static string StatePath => Path.Combine(AppConfig.GetDataDir(), "ota_state.json");
        private static string GetOtaReleasesRoot() => Path.Combine(AppConfig.GetDataDir(), "ota_releases");

        // Null: the file is there but cannot be read right now. Try later, and never save over it.
        private static OtaState ReadOtaState()
        {
            if (File.Exists(StatePath))
            {
                try { return JsonSerializer.Deserialize<OtaState>(File.ReadAllText(StatePath)) ?? new(null, null, false, null); }
                catch (Exception ex) when (ex is IOException or JsonException or UnauthorizedAccessException)
                {
                    Debug.WriteLine("[OTA] State read failed: " + ex.Message);
                    return ex is JsonException ? new(null, null, false, null) : null;
                }
            }

            string dataDir = AppConfig.GetDataDir();
            string versionPath = Path.Combine(dataDir, "ota_version.txt");
            string pointerPath = Path.Combine(dataDir, "ota_active_release.txt");
            try
            {
                if (!File.Exists(versionPath)) return new(null, null, false, null);
                string version = File.ReadAllText(versionPath).Trim().TrimStart('v', 'V');
                string folder = File.Exists(pointerPath) ? File.ReadAllText(pointerPath).Trim() : "";
                if (!IsOtaFolderName(folder) || !File.Exists(Path.Combine(GetOtaReleasesRoot(), folder, "index.html"))) folder = "";
                return new(new(folder, version, ""), null, false, null);
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                Debug.WriteLine("[OTA] Legacy state read failed: " + ex.Message);
                return new(null, null, false, null);
            }
        }

        private static bool IsOtaFolderName(string name) =>
            !string.IsNullOrWhiteSpace(name) && name is not ("." or "..") && Path.GetFileName(name) == name
                && name.IndexOfAny(Path.GetInvalidFileNameChars()) < 0;

        private static void SaveOtaState(OtaState state)
        {
            string temp = StatePath + ".tmp";
            try
            {
                using (var stream = new FileStream(temp, FileMode.Create, FileAccess.Write, FileShare.None))
                {
                    JsonSerializer.Serialize(stream, state);
                    stream.Flush(flushToDisk: true);
                }
                File.Move(temp, StatePath, overwrite: true);
            }
            finally { File.Delete(temp); }
        }

        public static string GetEffectiveLocalVersion() => GetConfirmedOta()?.Version ?? AppConfig.GetVersionString();

        internal static OtaRelease GetConfirmedOta()
        {
            lock (OtaLock)
            {
                var release = ReadOtaState()?.Active;
                return IsUsableOta(release) ? release : null;
            }
        }

        private static bool IsUsableOta(OtaRelease release) =>
            release != null && (release.Folder == "" || IsOtaFolderName(release.Folder))
            && IsVersionNewer(release.Version, AppConfig.GetVersionString())
            && File.Exists(Path.Combine(release.DirectoryPath, "index.html"));

        internal static bool IsOtaTagRejected(string tag)
        {
            lock (OtaLock)
            {
                var state = ReadOtaState();
                return state == null || string.Equals(state.RejectedTag, tag, StringComparison.OrdinalIgnoreCase)
                    || string.Equals(state.Pending?.Tag, tag, StringComparison.OrdinalIgnoreCase);
            }
        }

        private static bool StageOta(OtaRelease release, CancellationToken token)
        {
            lock (OtaLock)
            {
                token.ThrowIfCancellationRequested();
                var state = ReadOtaState();
                if (state == null || state.Pending != null || string.Equals(state.RejectedTag, release.Tag, StringComparison.OrdinalIgnoreCase)
                    || !IsVersionNewer(release.Version, state.Active?.Version ?? AppConfig.GetVersionString())) return false;
                SaveOtaState(state with { Pending = release, BootStarted = false });
                return true;
            }
        }

        internal static OtaRelease BeginOtaBoot()
        {
            lock (OtaLock)
            {
                var state = ReadOtaState();
                if (state?.Pending == null) return null;
                if (state.BootStarted || !IsUsableOta(state.Pending) || !IsValidWebBundle(state.Pending.DirectoryPath))
                {
                    SaveOtaState(state with { Pending = null, BootStarted = false, RejectedTag = state.Pending.Tag });
                    return null;
                }
                SaveOtaState(state with { BootStarted = true });
                return state.Pending;
            }
        }

        internal static bool FinishOtaBoot(OtaRelease release, bool ready)
        {
            lock (OtaLock)
            {
                var state = ReadOtaState();
                if (state is not { BootStarted: true } || state.Pending != release) return false;
                if (!ready)
                {
                    SaveOtaState(state with { Pending = null, BootStarted = false, RejectedTag = release.Tag });
                    return true;
                }
                SaveOtaState(state with { Active = release, Pending = null, BootStarted = false, RejectedTag = null });
                if (state.Active?.Folder is { Length: > 0 } oldFolder && IsOtaFolderName(oldFolder))
                {
                    try { Directory.Delete(state.Active.DirectoryPath, recursive: true); }
                    catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
                    { Debug.WriteLine("[OTA] Previous release cleanup failed: " + ex.Message); }
                }
                return true;
            }
        }

        private static bool IsValidWebBundle(string directory)
        {
            try
            {
                string html = File.ReadAllText(Path.Combine(directory, "index.html"));
                var entry = Regex.Match(html, """<script\b[^>]*\bsrc=["'](?:/|\./)?(assets/[^"'?#]+)["']""", RegexOptions.IgnoreCase);
                if (!entry.Success) return false;
                string assets = Path.Combine(directory, "assets") + Path.DirectorySeparatorChar;
                string script = Path.GetFullPath(Path.Combine(directory, entry.Groups[1].Value));
                return script.StartsWith(assets, StringComparison.OrdinalIgnoreCase) && new FileInfo(script).Length > 0;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or ArgumentException) { return false; }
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
