using System;
using System.IO;
using System.Reflection;
using System.Text.Json;
using Microsoft.Win32;

namespace DayRhythm
{
    internal sealed class UserSettings
    {
        public bool AutoLaunch { get; set; } = true;
        public string RemoteWsUrl { get; set; } = "";
        public bool ShowDesktopCapsule { get; set; } = true;
        public bool AlertsOnSecondaryScreen { get; set; } = true;
        public string CapsuleOrientation { get; set; } = "horizontal";
        public string CapsuleSize { get; set; } = "md";
        public bool CapsuleShimmerEnabled { get; set; } = true;
        public string CapsuleMonitorId { get; set; } = "";
        public int? CapsuleOffsetX { get; set; }
        public int? CapsuleOffsetBottom { get; set; }
        public int? CapsuleX { get; set; }
        public int? CapsuleY { get; set; }
        public string SyncUid { get; set; } = "";
        public string SpircAuthToken { get; set; } = "";
    }

    internal static class AppConfig
    {
        public const string GithubRepo = "TarekAboElftuoh/-DayRhythm";
        public const string AppVersion = "DAYRHYTHM_APP_VERSION";
        public const string DefaultRemoteWsUrl = "DAYRHYTHM_REMOTE_WS_URL";
        public const string DefaultSpircAuthToken = "DAYRHYTHM_SPIRC_AUTH_TOKEN";

        private const string RunRegistryKey = @"Software\Microsoft\Windows\CurrentVersion\Run";
        private const string RunValueName = "DayRhythm";

        public static string GetVersionString()
        {
            Version v = typeof(AppConfig).Assembly.GetName().Version;
            if (v != null && (v.Major > 0 || v.Minor > 0 || v.Build > 0))
            {
                return $"{v.Major}.{v.Minor}.{Math.Max(0, v.Build)}";
            }
            if (!string.IsNullOrWhiteSpace(AppVersion) && !AppVersion.StartsWith("DAYRHYTHM_", StringComparison.Ordinal))
            {
                return AppVersion.Trim();
            }
            return "2.0.126";
        }

        public static string GetNativeRev()
        {
            foreach (AssemblyMetadataAttribute attr in typeof(AppConfig).Assembly.GetCustomAttributes<AssemblyMetadataAttribute>())
            {
                if (string.Equals(attr.Key, "NativeRev", StringComparison.Ordinal))
                {
                    return (attr.Value ?? "").Trim();
                }
            }
            return "";
        }

        public static string GetSpircAuthToken(UserSettings settings)
        {
            string fromSettings = settings?.SpircAuthToken?.Trim() ?? "";
            if (!string.IsNullOrEmpty(fromSettings)) return fromSettings;
            string fromEnv = (Environment.GetEnvironmentVariable("SPIRC_AUTH_TOKEN") ?? "").Trim();
            if (!string.IsNullOrEmpty(fromEnv)) return fromEnv;
            return DefaultSpircAuthToken.StartsWith("DAYRHYTHM_", StringComparison.Ordinal)
                ? ""
                : DefaultSpircAuthToken.Trim();
        }

        public static string GetDataDir()
        {
            string dir = Path.Combine(
                Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
                "DayRhythm"
            );
            Directory.CreateDirectory(dir);
            return dir;
        }

        public static UserSettings LoadSettings()
        {
            try
            {
                string path = Path.Combine(GetDataDir(), "config.json");
                if (File.Exists(path))
                {
                    string json = File.ReadAllText(path);
                    UserSettings parsed = JsonSerializer.Deserialize<UserSettings>(json);
                    if (parsed != null)
                    {
                        return parsed;
                    }
                }
            }
            catch
            {
                // Fallback to defaults
            }

            string defaultWs = DefaultRemoteWsUrl.StartsWith("DAYRHYTHM_", StringComparison.Ordinal)
                ? ""
                : DefaultRemoteWsUrl.Trim();
            return new UserSettings { AutoLaunch = true, RemoteWsUrl = defaultWs };
        }

        public static bool SaveSettings(UserSettings settings)
        {
            try
            {
                string path = Path.Combine(GetDataDir(), "config.json");
                string json = JsonSerializer.Serialize(settings, new JsonSerializerOptions { WriteIndented = true });
                string temporary = path + ".tmp";
                File.WriteAllText(temporary, json);
                File.Move(temporary, path, overwrite: true);
                return true;
            }
            catch
            {
                return false;
            }
        }

        public static void ApplyAutoLaunch(bool enabled)
        {
            try
            {
                using (RegistryKey key = Registry.CurrentUser.OpenSubKey(RunRegistryKey, true))
                {
                    if (key == null) return;
                    if (enabled)
                    {
                        string exePath = Environment.ProcessPath;
                        if (!string.IsNullOrWhiteSpace(exePath))
                        {
                            key.SetValue(RunValueName, "\"" + exePath + "\" --background");
                        }
                    }
                    else
                    {
                        key.DeleteValue(RunValueName, false);
                    }
                }
            }
            catch
            {
                // Ignore registry access issues
            }
        }
    }
}
