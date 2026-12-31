using System;
using System.IO;
using System.Linq;
using System.Text.Json;

namespace DayRhythm
{
    /// <summary>Small capped log files. Only kinds, exception types and stacks: never message text or content.</summary>
    internal static class SafeLog
    {
        internal const long MaxBytes = 1024 * 1024;

        /// <summary>Appends, first moving a full file aside so two generations at most are kept.</summary>
        internal static void Append(string path, string line)
        {
            var file = new FileInfo(path);
            if (file.Exists && file.Length >= MaxBytes) File.Move(path, path + ".old", overwrite: true);
            File.AppendAllText(path, line);
        }

        /// <summary>Exception messages can quote alert or medicine text, so they are left out.</summary>
        internal static string Describe(object error) => error switch
        {
            Exception ex => $"{ex.GetType().FullName} 0x{ex.HResult:X8} {ex.InnerException?.GetType().FullName}\n{ex.StackTrace}",
            string safe => safe,
            _ => error?.GetType().FullName ?? "unknown",
        };

        /// <summary>The bridge message's "type" field, reduced to a short plain word.</summary>
        internal static string MessageType(string json)
        {
            try
            {
                using JsonDocument doc = JsonDocument.Parse(json ?? "");
                string type = doc.RootElement.GetProperty("type").GetString() ?? "";
                return new string(type.Where(c => char.IsAsciiLetterOrDigit(c) || c is '-' or '_' or ':').Take(40).ToArray());
            }
            catch (Exception ex) when (ex is JsonException or InvalidOperationException or System.Collections.Generic.KeyNotFoundException)
            {
                return "?";
            }
        }
    }
}
