using System;
using System.Diagnostics;
using System.IO;
using System.Text.Json;

namespace DayRhythm
{
    internal static class ScreenShieldScheduleStore
    {
        internal sealed record Snapshot(ScreenShieldManager.Schedule Schedule, long NativeSnoozeUntil);

        private static string GetPath() => Path.Combine(AppConfig.GetDataDir(), "shield-schedule.json");

        public static Snapshot Load()
        {
            try
            {
                string path = GetPath();
                if (!File.Exists(path)) return null;
                using var stream = File.OpenRead(path);
                var snapshot = JsonSerializer.Deserialize<Snapshot>(stream);
                return snapshot?.Schedule?.IsValid == true && snapshot.NativeSnoozeUntil >= 0 ? snapshot : null;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException or JsonException)
            {
                Debug.WriteLine("[ScreenShield] schedule load failed: " + ex.Message);
                return null;
            }
        }

        public static bool Save(Snapshot snapshot)
        {
            try
            {
                string path = GetPath();
                string temporaryPath = path + ".tmp";
                using (var stream = File.Create(temporaryPath))
                {
                    JsonSerializer.Serialize(stream, snapshot);
                    stream.Flush(flushToDisk: true);
                }
                File.Move(temporaryPath, path, overwrite: true);
                return true;
            }
            catch (Exception ex) when (ex is IOException or UnauthorizedAccessException)
            {
                Debug.WriteLine("[ScreenShield] schedule save failed: " + ex.Message);
                return false;
            }
        }
    }
}
