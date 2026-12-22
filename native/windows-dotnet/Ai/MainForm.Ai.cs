using System;
using System.Diagnostics;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Serialization;
using DayRhythm.Ai;

namespace DayRhythm
{
    internal sealed partial class MainForm
    {
        private const int AiBridgeVersion = 1;
        private const string AiCapsEvent = "dayrhythm:ai-caps";
        private const string CoreDllFileName = "DayRhythmCore.dll";

        private static readonly JsonSerializerOptions AiJsonOptions = new JsonSerializerOptions
        {
            DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
        };

        private AiPackDownloader _aiPackDownloader;

        private AiPackDownloader GetAiPackDownloader() =>
            _aiPackDownloader ??= new AiPackDownloader(DispatchAiEvent);

        private bool TryRouteAi(string type, JsonElement message)
        {
            if (!string.Equals(type, "ai", StringComparison.Ordinal)) return false;

            if (message.TryGetProperty("v", out var versionEl)
                && (versionEl.ValueKind != JsonValueKind.Number
                    || !versionEl.TryGetInt32(out int version)
                    || version != AiBridgeVersion))
            {
                return true;
            }

            if (!message.TryGetProperty("op", out var opEl) || opEl.ValueKind != JsonValueKind.String)
                return true;

            string op = opEl.GetString() ?? "";
            string packId = message.TryGetProperty("packId", out var pidEl) && pidEl.ValueKind == JsonValueKind.String
                ? (pidEl.GetString() ?? "")
                : "";

            switch (op)
            {
                case "caps":
                    DispatchAiEvent(AiCapsEvent, BuildAiCaps());
                    return true;
                case "account.set":
                    HandleAiAccountSet(message);
                    return true;
                case "pack.status":
                    GetAiPackDownloader().RequestStatus(packId);
                    return true;
                case "pack.download":
                case "pack.resume":
                    GetAiPackDownloader().StartDownload(packId);
                    return true;
                case "pack.pause":
                    GetAiPackDownloader().Pause(packId);
                    return true;
                case "pack.verify":
                    GetAiPackDownloader().Verify(packId);
                    return true;
                case "pack.delete":
                    GetAiPackDownloader().Delete(packId);
                    return true;
                default:
                    return true;
            }
        }

        private object BuildAiCaps()
        {
            bool corePresent = File.Exists(Path.Combine(AppContext.BaseDirectory, CoreDllFileName));
            long totalRamMb = GC.GetGCMemoryInfo().TotalAvailableMemoryBytes / (1024L * 1024L);
            long freeDisk = AiPackStore.AvailableDiskBytes();

            return new
            {
                v = AiBridgeVersion,
                platform = "windows",
                packs = GetAiPackDownloader().GetAllPackStatuses(),
                engines = new
                {
                    embed = false,
                    llm = false,
                    stt = false,
                    voiceprint = false,
                },
                totalRamMb = totalRamMb > 0 ? (long?)totalRamMb : null,
                freeDiskBytes = freeDisk >= 0 ? (long?)freeDisk : null,
                llmAudio = false,
                reason = corePresent ? null : "engine_unavailable",
            };
        }

        private static void HandleAiAccountSet(JsonElement message)
        {
            string uid = message.TryGetProperty("uid", out var uidEl) && uidEl.ValueKind == JsonValueKind.String
                ? (uidEl.GetString() ?? "")
                : "";
            AiAccount.SetUid(uid);
        }

        private void DispatchAiEvent(string eventName, object detail)
        {
            RunOnUi(() =>
            {
                if (_isQuitting || Disposing || IsDisposed) return;
                try
                {
                    var core = _webView?.CoreWebView2;
                    if (core == null || !IsAppMessageSource(core.Source)) return;

                    string origin = JsonSerializer.Serialize(VirtualAppOrigin);
                    string payload = JsonSerializer.Serialize(detail, AiJsonOptions);
                    string script = $"location.origin === {origin} && (window.dispatchEvent(new CustomEvent("
                        + $"{JsonSerializer.Serialize(eventName)}, {{ detail: {payload} }})), true)";
                    _ = core.ExecuteScriptAsync(script);
                }
                catch (Exception ex) when (ex is InvalidOperationException or COMException)
                {
                    Debug.WriteLine("[MainForm] AI event delivery failed: " + ex.Message);
                }
            });
        }
    }
}
