using System;
using System.Diagnostics;
using System.IO;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace DayRhythm.Ai;

internal sealed class LocalLlmService : IDisposable
{
    internal const string DefaultPackId = "llm-qwen35-4b";
    private const string ChunkEvent = "dayrhythm:local-llm-chunk";
    private const int IdleUnloadMs = 300_000;
    private const long StreamBatchMs = 50L;

    private readonly Action<string, object> _dispatch;
    private readonly LlamaServerHost _host = new LlamaServerHost();
    private readonly HttpClient _http = new HttpClient { Timeout = Timeout.InfiniteTimeSpan };
    private readonly SemaphoreSlim _gate = new SemaphoreSlim(1, 1);
    private readonly object _activeLock = new object();
    private readonly Timer _idleTimer;

    private CancellationTokenSource _activeCts;
    private string _activeReqId = "";
    private bool _disposed;

    internal LocalLlmService(Action<string, object> dispatchEvent)
    {
        _dispatch = dispatchEvent;
        _idleTimer = new Timer(_ => OnIdleTimeout(), null, Timeout.Infinite, Timeout.Infinite);
    }

    internal void Prompt(string reqId, string packId, string messagesJson, string jsonSchemaJson, int maxTokens)
    {
        string safeReqId = reqId ?? "";
        if (_disposed) { EmitChunk(safeReqId, "", true, null, "engine_unavailable"); return; }

        string targetPack = string.IsNullOrWhiteSpace(packId) ? DefaultPackId : packId;
        CancellationTokenSource cts;
        lock (_activeLock)
        {
            CancelActiveLocked();
            cts = new CancellationTokenSource();
            _activeCts = cts;
            _activeReqId = safeReqId;
        }
        _idleTimer.Change(Timeout.Infinite, Timeout.Infinite);
        _ = Task.Run(() => RunPromptAsync(safeReqId, targetPack, messagesJson, jsonSchemaJson, maxTokens, cts));
    }

    internal void Abort(string reqId)
    {
        lock (_activeLock)
        {
            if (!string.IsNullOrEmpty(reqId) && !string.Equals(_activeReqId, reqId, StringComparison.Ordinal)) return;
            CancelActiveLocked();
        }
    }

    internal void Unload(string packId = null)
    {
        Abort("");
        if (!string.IsNullOrEmpty(packId))
        {
            string active = _host.ActivePackId;
            var def = AiPackManifest.Load().Find(packId);
            bool isRuntime = def != null && def.IsRuntime;
            if (!isRuntime && !string.IsNullOrEmpty(active) && !string.Equals(active, packId, StringComparison.Ordinal))
                return;
        }
        _idleTimer.Change(Timeout.Infinite, Timeout.Infinite);
        _host.Stop();
    }

    public void Dispose()
    {
        if (_disposed) return;
        _disposed = true;
        _idleTimer.Dispose();
        Abort("");
        _host.Dispose();
        _http.Dispose();
        _gate.Dispose();
    }

    private async Task RunPromptAsync(
        string reqId, string packId, string messagesJson, string schemaJson, int maxTokens, CancellationTokenSource cts)
    {
        CancellationToken ct = cts.Token;
        try { await _gate.WaitAsync(ct).ConfigureAwait(false); }
        catch (OperationCanceledException) { EmitChunk(reqId, "", true, "aborted", null); CleanupActive(cts); return; }

        try
        {
            var manifest = AiPackManifest.Load();
            string startErr = await _host.EnsureRunningAsync(manifest, manifest.Find(packId), ct).ConfigureAwait(false);
            if (startErr != null)
            {
                bool aborted = startErr == "aborted";
                EmitChunk(reqId, "", true, aborted ? "aborted" : null, aborted ? null : startErr);
                return;
            }
            await StreamChatAsync(reqId, messagesJson, schemaJson, maxTokens, ct).ConfigureAwait(false);
        }
        catch (OperationCanceledException) { EmitChunk(reqId, "", true, "aborted", null); }
        catch (Exception ex)
        {
            Debug.WriteLine("[LocalLlmService] prompt failed: " + ex.Message);
            EmitChunk(reqId, "", true, null, "llm_failed");
        }
        finally
        {
            CleanupActive(cts);
            if (!_disposed) _idleTimer.Change(IdleUnloadMs, Timeout.Infinite);
            _gate.Release();
        }
    }

    private async Task StreamChatAsync(string reqId, string messagesJson, string schemaJson, int maxTokens, CancellationToken ct)
    {
        string body = BuildRequestBody(messagesJson, schemaJson, maxTokens);
        using var req = new HttpRequestMessage(HttpMethod.Post, $"http://127.0.0.1:{_host.Port}/v1/chat/completions");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _host.ApiKey);
        req.Content = new StringContent(body, Encoding.UTF8, "application/json");

        using var resp = await _http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct).ConfigureAwait(false);
        if (!resp.IsSuccessStatusCode) { EmitChunk(reqId, "", true, null, "http"); return; }

        using var stream = await resp.Content.ReadAsStreamAsync(ct).ConfigureAwait(false);
        using var reader = new StreamReader(stream, Encoding.UTF8);
        var pending = new StringBuilder();
        var sw = Stopwatch.StartNew();
        long lastEmitMs = 0L;
        string finishReason = null;

        while (!ct.IsCancellationRequested)
        {
            string line = await reader.ReadLineAsync(ct).ConfigureAwait(false);
            if (line == null) break;
            if (!line.StartsWith("data:", StringComparison.Ordinal)) continue;
            string data = line.Substring(5).Trim();
            if (data.Length == 0) continue;
            if (data == "[DONE]") break;

            ParseSseDelta(data, pending, ref finishReason);
            if (pending.Length > 0 && sw.ElapsedMilliseconds - lastEmitMs >= StreamBatchMs)
            {
                EmitChunk(reqId, pending.ToString(), false, null, null);
                pending.Clear();
                lastEmitMs = sw.ElapsedMilliseconds;
            }
        }
        EmitChunk(reqId, pending.ToString(), true, finishReason ?? "stop", null);
    }

    private static string BuildRequestBody(string messagesJson, string schemaJson, int maxTokens)
    {
        int safeMax = Math.Clamp(maxTokens > 0 ? maxTokens : 512, 16, 2048);
        using var ms = new MemoryStream();
        using (var w = new Utf8JsonWriter(ms))
        {
            w.WriteStartObject();
            w.WritePropertyName("messages");
            using (var mDoc = JsonDocument.Parse(string.IsNullOrWhiteSpace(messagesJson) ? "[]" : messagesJson))
                mDoc.RootElement.WriteTo(w);
            w.WriteBoolean("stream", true);
            w.WriteNumber("max_tokens", safeMax);
            w.WriteNumber("temperature", 0.1);
            w.WritePropertyName("chat_template_kwargs");
            JsonSerializer.Serialize(w, new { enable_thinking = false });
            if (!string.IsNullOrWhiteSpace(schemaJson))
            {
                using var sDoc = JsonDocument.Parse(schemaJson);
                if (sDoc.RootElement.ValueKind == JsonValueKind.Object && sDoc.RootElement.EnumerateObject().MoveNext())
                {
                    w.WritePropertyName("response_format");
                    w.WriteStartObject();
                    w.WriteString("type", "json_schema");
                    w.WritePropertyName("json_schema");
                    w.WriteStartObject();
                    w.WriteString("name", "response");
                    w.WriteBoolean("strict", true);
                    w.WritePropertyName("schema");
                    sDoc.RootElement.WriteTo(w);
                    w.WriteEndObject();
                    w.WriteEndObject();
                }
            }
            w.WriteEndObject();
        }
        return Encoding.UTF8.GetString(ms.ToArray());
    }

    private static void ParseSseDelta(string json, StringBuilder pending, ref string finishReason)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (!doc.RootElement.TryGetProperty("choices", out var choices) || choices.ValueKind != JsonValueKind.Array) return;
            foreach (var c in choices.EnumerateArray())
            {
                if (c.TryGetProperty("delta", out var d) && d.TryGetProperty("content", out var text) && text.ValueKind == JsonValueKind.String)
                    pending.Append(text.GetString());
                if (c.TryGetProperty("finish_reason", out var fr) && fr.ValueKind == JsonValueKind.String)
                    finishReason = fr.GetString();
                break;
            }
        }
        catch { }
    }

    private void OnIdleTimeout()
    {
        if (_disposed) return;
        lock (_activeLock) { if (_activeCts != null) return; }
        _host.Stop();
    }

    private void CancelActiveLocked() { try { _activeCts?.Cancel(); } catch { } }

    private void CleanupActive(CancellationTokenSource cts)
    {
        lock (_activeLock)
        {
            if (ReferenceEquals(_activeCts, cts)) { _activeCts = null; _activeReqId = ""; }
        }
        try { cts.Dispose(); } catch { }
    }

    private void EmitChunk(string reqId, string deltaText, bool done, string finishReason, string error) =>
        _dispatch(ChunkEvent, new { reqId, deltaText, done, finishReason, error });
}
