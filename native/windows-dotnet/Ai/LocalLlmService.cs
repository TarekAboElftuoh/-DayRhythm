using System;
using System.Collections.Generic;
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
    internal readonly record struct Sampling(double? Temperature, double? TopP, double? RepeatPenalty);
    internal void Prompt(string reqId, string packId, string messagesJson, string jsonSchemaJson, int maxTokens,
                         Sampling sampling = default)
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
        _ = Task.Run(() => RunPromptAsync(safeReqId, targetPack, messagesJson, jsonSchemaJson, maxTokens, sampling, cts));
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
        string reqId, string packId, string messagesJson, string schemaJson, int maxTokens, Sampling sampling, CancellationTokenSource cts)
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
            await StreamChatAsync(reqId, messagesJson, schemaJson, maxTokens, sampling, ct).ConfigureAwait(false);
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

    private async Task StreamChatAsync(string reqId, string messagesJson, string schemaJson, int maxTokens, Sampling sampling, CancellationToken ct)
    {
        string body = BuildRequestBody(messagesJson, schemaJson, maxTokens, sampling);
        using var req = new HttpRequestMessage(HttpMethod.Post, $"http://127.0.0.1:{_host.Port}/v1/chat/completions");
        req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", _host.ApiKey);
        req.Content = new StringContent(body, Encoding.UTF8, "application/json");

        using var resp = await _http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct).ConfigureAwait(false);
        if (!resp.IsSuccessStatusCode) { EmitChunk(reqId, "", true, null, await ReadHttpErrorAsync(resp, ct).ConfigureAwait(false)); return; }

        using var stream = await resp.Content.ReadAsStreamAsync(ct).ConfigureAwait(false);
        using var reader = new StreamReader(stream, Encoding.UTF8);
        var pending = new StringBuilder();
        var sw = Stopwatch.StartNew();
        long lastEmitMs = 0L;
        string finishReason = null;
        string error = null;
        bool ended = false;

        while (!ct.IsCancellationRequested)
        {
            string line = await reader.ReadLineAsync(ct).ConfigureAwait(false);
            if (line == null) break;
            if (!line.StartsWith("data:", StringComparison.Ordinal)) continue;
            string data = line.Substring(5).Trim();
            if (data.Length == 0) continue;
            if (data == "[DONE]") { ended = true; break; }

            ParseSseDelta(data, pending, ref finishReason, ref error);
            if (error != null) break;
            if (pending.Length > 0 && sw.ElapsedMilliseconds - lastEmitMs >= StreamBatchMs)
            {
                EmitChunk(reqId, pending.ToString(), false, null, null);
                pending.Clear();
                lastEmitMs = sw.ElapsedMilliseconds;
            }
        }
        ct.ThrowIfCancellationRequested();
        // The server closed the stream without finishing: it crashed or ran out of memory.
        if (error == null && !ended && finishReason == null) error = "engine_crashed";
        EmitChunk(reqId, pending.ToString(), true, error == null ? finishReason ?? "stop" : null, error);
    }

    private static async Task<string> ReadHttpErrorAsync(HttpResponseMessage resp, CancellationToken ct) =>
        ErrorCode(await resp.Content.ReadAsStringAsync(ct).ConfigureAwait(false), "http_" + (int)resp.StatusCode);
    private static string ErrorCode(string detail, string fallback) =>
        detail.Contains("exceed_context_size", StringComparison.Ordinal) ? "context_length" : fallback;

    private static string BuildRequestBody(string messagesJson, string schemaJson, int maxTokens, Sampling sampling)
    {
        using var messages = JsonDocument.Parse(string.IsNullOrWhiteSpace(messagesJson) ? "[]" : messagesJson);
        using var schema = JsonDocument.Parse(string.IsNullOrWhiteSpace(schemaJson) ? "{}" : schemaJson);
        var body = new Dictionary<string, object>
        {
            ["messages"] = messages.RootElement,
            ["stream"] = true,
            ["max_tokens"] = Math.Clamp(maxTokens > 0 ? maxTokens : 512, 16, 2048),
            ["chat_template_kwargs"] = new { enable_thinking = false },
        };
        bool structured = schema.RootElement.ValueKind == JsonValueKind.Object && schema.RootElement.EnumerateObject().MoveNext();
        if (structured)
        {
            var format = new { name = "response", strict = true, schema = schema.RootElement };
            body["response_format"] = new { type = "json_schema", json_schema = format };
        }
        if (structured && sampling == default) body["temperature"] = 0.1;
        else
        {
            body["temperature"] = Math.Clamp(sampling.Temperature ?? 0.3, 0, 1.5);
            body["top_p"] = Math.Clamp(sampling.TopP ?? 0.8, 0.1, 1);
            body["repeat_penalty"] = Math.Clamp(sampling.RepeatPenalty ?? 1.05, 1, 1.4);
            body["repeat_last_n"] = 32;
        }
        return JsonSerializer.Serialize(body);
    }

    private static void ParseSseDelta(string json, StringBuilder pending, ref string finishReason, ref string error)
    {
        try
        {
            using var doc = JsonDocument.Parse(json);
            if (doc.RootElement.TryGetProperty("error", out var err)) { error = ErrorCode(err.GetRawText(), "llm_failed"); return; }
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
