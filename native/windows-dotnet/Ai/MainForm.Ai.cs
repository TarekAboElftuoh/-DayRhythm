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
        private LocalEmbedService _localEmbedService;
        private LocalLlmService _localLlmService;
        private AlarmVoiceGuard _alarmVoiceGuard;

        private AiPackDownloader GetAiPackDownloader() =>
            _aiPackDownloader ??= new AiPackDownloader(DispatchAiEvent, UnloadAiPack);

        private LocalEmbedService GetLocalEmbedService() =>
            _localEmbedService ??= new LocalEmbedService(DispatchAiEvent);

        private LocalLlmService GetLocalLlmService() =>
            _localLlmService ??= new LocalLlmService(DispatchAiEvent);

        private AlarmVoiceGuard GetAlarmVoiceGuard() =>
            _alarmVoiceGuard ??= new AlarmVoiceGuard(DispatchAiEvent, HandleVoiceAlertCommand);

        private void UnloadAiPack(string packId)
        {
            if (string.Equals(packId, LocalEmbedService.PackId, StringComparison.Ordinal))
                _localEmbedService?.Unload();
            else if (string.Equals(packId, AlarmVoiceGuard.PackId, StringComparison.Ordinal))
                _alarmVoiceGuard?.UnloadPack();
            else
                _localLlmService?.Unload(packId);
        }

        private void UnloadAiLlmForAlert() => _localLlmService?.Unload();

        private void DisposeAiServices()
        {
            try { _alarmVoiceGuard?.Dispose(); } catch { }
            try { _localLlmService?.Dispose(); } catch { }
            try { _localEmbedService?.Dispose(); } catch { }
            _alarmVoiceGuard = null;
            _localLlmService = null;
            _localEmbedService = null;
        }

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
            string reqId = message.TryGetProperty("reqId", out var ridEl) && ridEl.ValueKind == JsonValueKind.String
                ? (ridEl.GetString() ?? "")
                : "";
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
                case "embed":
                    HandleAiEmbed(reqId, message);
                    return true;
                case "llm.prompt":
                    HandleAiLlmPrompt(reqId, packId, message);
                    return true;
                case "llm.abort":
                    _localLlmService?.Abort(reqId);
                    return true;
                case "vp.enroll":
                    HandleVpEnroll(message);
                    return true;
                case "vp.cancel":
                    GetAlarmVoiceGuard().CancelEnrollment(ReadUid(message));
                    return true;
                case "vp.status":
                    GetAlarmVoiceGuard().RequestStatus(ReadUid(message));
                    return true;
                case "vp.clear":
                    GetAlarmVoiceGuard().ClearVoiceprint(ReadUid(message));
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
                    embed = NativeCore.IsTokenizerAvailable(),
                    llm = true,
                    stt = false,
                    voiceprint = true,
                },
                totalRamMb = totalRamMb > 0 ? (long?)totalRamMb : null,
                freeDiskBytes = freeDisk >= 0 ? (long?)freeDisk : null,
                llmAudio = false,
                reason = corePresent ? null : "engine_unavailable",
            };
        }

        private void HandleAiAccountSet(JsonElement message) => SetActiveAiUid(ReadUid(message));

        internal void SetActiveAiUid(string uid)
        {
            _localLlmService?.Abort("");
            AiAccount.SetUid(uid);
            _alarmVoiceGuard?.OnActiveUidChanged(AiAccount.CurrentUid);
            RunOnUi(SyncAlarmVoiceGuard);
        }

        private void HandleVpEnroll(JsonElement message)
        {
            int sampleIdx = message.TryGetProperty("sampleIdx", out var idxEl) && idxEl.TryGetInt32(out int idx) ? idx : 0;
            GetAlarmVoiceGuard().StartEnrollSample(ReadUid(message), sampleIdx);
        }

        private static string ReadUid(JsonElement message) =>
            message.TryGetProperty("uid", out var uidEl) && uidEl.ValueKind == JsonValueKind.String
                ? (uidEl.GetString() ?? "")
                : "";

        private void HandleAiEmbed(string reqId, JsonElement message)
        {
            string kind = message.TryGetProperty("kind", out var kindEl) && kindEl.ValueKind == JsonValueKind.String
                ? (kindEl.GetString() ?? "query")
                : "query";
            string[] texts = Array.Empty<string>();
            if (message.TryGetProperty("texts", out var arrEl) && arrEl.ValueKind == JsonValueKind.Array)
            {
                int count = arrEl.GetArrayLength();
                texts = new string[count];
                int i = 0;
                foreach (var item in arrEl.EnumerateArray())
                    texts[i++] = item.ValueKind == JsonValueKind.String ? (item.GetString() ?? "") : "";
            }
            GetLocalEmbedService().Embed(reqId, texts, kind);
        }

        private void HandleAiLlmPrompt(string reqId, string packId, JsonElement message)
        {
            string messagesJson = message.TryGetProperty("messages", out var msgEl) ? msgEl.GetRawText() : "[]";
            string schemaJson = message.TryGetProperty("jsonSchema", out var schEl) ? schEl.GetRawText() : "";
            int maxTokens = message.TryGetProperty("maxTokens", out var maxEl) && maxEl.TryGetInt32(out int mt) ? mt : 512;
            GetLocalLlmService().Prompt(reqId, packId, messagesJson, schemaJson, maxTokens);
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
