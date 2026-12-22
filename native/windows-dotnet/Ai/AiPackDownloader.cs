using System;
using System.Collections.Concurrent;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Threading;
using System.Threading.Tasks;

namespace DayRhythm.Ai;

internal sealed class AiPackDownloader
{
    private const string ProgressEvent = "dayrhythm:ai-pack-progress";
    private const long ProgressThrottleMs = 500L;
    private const int MaxRedirects = 5;

    private static readonly HttpClient Http = new HttpClient(new SocketsHttpHandler
    {
        AllowAutoRedirect = false,
        ConnectTimeout = TimeSpan.FromSeconds(20),
    }) { Timeout = Timeout.InfiniteTimeSpan };

    private readonly Action<string, object> _dispatch;
    private readonly Action<string> _onBeforeDelete;
    private readonly SemaphoreSlim _serialLock = new SemaphoreSlim(1, 1);
    private readonly ConcurrentDictionary<string, CancellationTokenSource> _activeCts = new();
    private readonly ConcurrentDictionary<string, string> _liveStates = new();

    internal AiPackDownloader(Action<string, object> dispatchEvent, Action<string> onBeforeDelete = null)
    { _dispatch = dispatchEvent; _onBeforeDelete = onBeforeDelete; }

    internal object[] GetAllPackStatuses()
    {
        var manifest = AiPackManifest.Load();
        return manifest.VisiblePacks().Select(p => BuildCurrentStatus(manifest, p)).ToArray();
    }

    internal void RequestStatus(string packId)
    {
        var manifest = AiPackManifest.Load();
        var pack = manifest.Find(packId);
        if (pack != null) _dispatch(ProgressEvent, BuildCurrentStatus(manifest, pack));
    }

    internal void StartDownload(string packId)
    {
        var manifest = AiPackManifest.Load();
        var pack = manifest.Find(packId);
        if (pack == null || !pack.IsDownloadable()) return;
        long total = manifest.TotalBytesWithRequired(pack);
        if (AiPackStore.IsReadyWithRequired(manifest, pack)) { Emit(pack, "ready", total, total, AiPackStore.InstalledBytesWithRequired(manifest, pack)); return; }
        long done = AiPackStore.BytesDoneWithRequired(manifest, pack);
        if (!AiPackStore.HasEnoughSpace(Math.Max(0L, total - done))) { Emit(pack, "error", done, total, 0L, "no_space"); return; }
        CancelExisting(packId);
        var cts = new CancellationTokenSource();
        _activeCts[packId] = cts;
        Emit(pack, "queued", done, total, 0L);
        _ = Task.Run(() => RunQueuedDownloadAsync(manifest, pack, cts.Token));
    }

    internal void Pause(string packId)
    {
        var manifest = AiPackManifest.Load();
        var pack = manifest.Find(packId);
        if (pack == null) return;
        CancelExisting(packId);
        Emit(pack, "paused", AiPackStore.BytesDoneWithRequired(manifest, pack), manifest.TotalBytesWithRequired(pack), 0L);
    }

    internal void Verify(string packId)
    {
        var manifest = AiPackManifest.Load();
        var pack = manifest.Find(packId);
        if (pack == null || !pack.IsDownloadable()) return;
        long total = manifest.TotalBytesWithRequired(pack);
        Emit(pack, "verifying", AiPackStore.BytesDoneWithRequired(manifest, pack), total, 0L);
        _ = Task.Run(() =>
        {
            if (AiPackStore.VerifyPackWithRequired(manifest, pack))
            {
                if (!File.Exists(AiPackStore.ReadyFile(pack))) AiPackStore.WriteReadyMarker(pack);
                Emit(pack, "ready", total, total, AiPackStore.InstalledBytesWithRequired(manifest, pack));
            }
            else Emit(pack, "corrupt", AiPackStore.BytesDoneWithRequired(manifest, pack), total, 0L, "hash_mismatch");
        });
    }

    internal void Delete(string packId)
    {
        var manifest = AiPackManifest.Load();
        var pack = manifest.Find(packId);
        if (pack == null) return;
        CancelExisting(packId);
        _ = Task.Run(() =>
        {
            _onBeforeDelete?.Invoke(packId);
            AiPackStore.DeletePackAndUnusedRequires(manifest, pack);
            _liveStates.TryRemove(packId, out _);
            Emit(pack, "absent", 0L, manifest.TotalBytesWithRequired(pack), 0L);
        });
    }

    private async Task RunQueuedDownloadAsync(AiPackManifest manifest, AiPackDefinition pack, CancellationToken ct)
    {
        long total = manifest.TotalBytesWithRequired(pack);
        try { await _serialLock.WaitAsync(ct).ConfigureAwait(false); }
        catch (OperationCanceledException) { return; }

        try
        {
            foreach (var req in manifest.RequiredForWindows(pack))
            {
                if (AiPackStore.IsSinglePackReady(req)) continue;
                string err = await DownloadSinglePackAsync(manifest, pack, req, total, ct).ConfigureAwait(false);
                if (err != null) { EmitFailure(manifest, pack, total, err); return; }
            }
            string packErr = await DownloadSinglePackAsync(manifest, pack, pack, total, ct).ConfigureAwait(false);
            if (packErr != null) { EmitFailure(manifest, pack, total, packErr); return; }
            Emit(pack, "ready", total, total, AiPackStore.InstalledBytesWithRequired(manifest, pack));
        }
        catch (OperationCanceledException) { }
        catch { Emit(pack, "error", AiPackStore.BytesDoneWithRequired(manifest, pack), total, 0L, "network"); }
        finally { _serialLock.Release(); }
    }

    private async Task<string> DownloadSinglePackAsync(
        AiPackManifest manifest, AiPackDefinition owner, AiPackDefinition target, long total, CancellationToken ct)
    {
        Directory.CreateDirectory(AiPackStore.PackVersionDir(target));
        var sw = Stopwatch.StartNew();
        long lastEmitMs = -ProgressThrottleMs;
        foreach (var pf in target.Files)
        {
            ct.ThrowIfCancellationRequested();
            string fin = AiPackStore.FinalFile(target, pf);
            if (File.Exists(fin) && AiPackStore.VerifyFileSha256(fin, pf.Sha256))
            {
                if (pf.Unzip && !Directory.Exists(AiPackStore.ExtractedDir(target))) AiZip.ExtractSafely(fin, AiPackStore.ExtractedDir(target));
                continue;
            }
            string part = AiPackStore.PartFile(target, pf);
            string err = await DownloadFileWithRangeAsync(manifest, owner, pf, part, total, sw, lastEmitMs, ct).ConfigureAwait(false);
            if (err != null) return err;
            Emit(owner, "verifying", AiPackStore.BytesDoneWithRequired(manifest, owner), total, 0L);
            if (!AiPackStore.VerifyFileSha256(part, pf.Sha256)) { try { File.Delete(part); } catch { } return "hash_mismatch"; }
            File.Move(part, fin, overwrite: true);
            if (pf.Unzip) AiZip.ExtractSafely(fin, AiPackStore.ExtractedDir(target));
            lastEmitMs = sw.ElapsedMilliseconds;
        }
        AiPackStore.WriteReadyMarker(target);
        return null;
    }

    private async Task<string> DownloadFileWithRangeAsync(
        AiPackManifest manifest, AiPackDefinition owner, AiPackFile pf, string partPath,
        long total, Stopwatch sw, long lastEmitMs, CancellationToken ct)
    {
        long offset = File.Exists(partPath) ? new FileInfo(partPath).Length : 0L;
        using HttpResponseMessage resp = await SendHttpsFollowRedirectsAsync(pf.Url, offset, ct).ConfigureAwait(false);
        if (resp == null) return "network";
        if (resp.StatusCode == HttpStatusCode.RequestedRangeNotSatisfiable && offset > 0L)
        {
            File.Delete(partPath);
            return await DownloadFileWithRangeAsync(manifest, owner, pf, partPath, total, sw, lastEmitMs, ct).ConfigureAwait(false);
        }
        if (resp.StatusCode != HttpStatusCode.OK && resp.StatusCode != HttpStatusCode.PartialContent) return "http";

        bool append = offset > 0L && resp.StatusCode == HttpStatusCode.PartialContent;
        if (offset > 0L && resp.StatusCode == HttpStatusCode.OK) { File.Delete(partPath); append = false; }

        using Stream src = await resp.Content.ReadAsStreamAsync(ct).ConfigureAwait(false);
        using FileStream dst = new FileStream(partPath, append ? FileMode.Append : FileMode.Create, FileAccess.Write, FileShare.None);
        byte[] buf = new byte[65536];
        int n;
        while ((n = await src.ReadAsync(buf, 0, buf.Length, ct).ConfigureAwait(false)) > 0)
        {
            await dst.WriteAsync(buf, 0, n, ct).ConfigureAwait(false);
            if (sw.ElapsedMilliseconds - lastEmitMs >= ProgressThrottleMs)
            {
                lastEmitMs = sw.ElapsedMilliseconds;
                Emit(owner, "downloading", AiPackStore.BytesDoneWithRequired(manifest, owner), total, 0L);
            }
        }
        dst.Flush(true);
        return null;
    }

    private static async Task<HttpResponseMessage> SendHttpsFollowRedirectsAsync(string url, long offset, CancellationToken ct)
    {
        Uri current = new Uri(url);
        for (int hop = 0; hop <= MaxRedirects; hop++)
        {
            if (!string.Equals(current.Scheme, Uri.UriSchemeHttps, StringComparison.OrdinalIgnoreCase)) return null;
            using var req = new HttpRequestMessage(HttpMethod.Get, current);
            if (offset > 0L) req.Headers.Range = new RangeHeaderValue(offset, null);
            var resp = await Http.SendAsync(req, HttpCompletionOption.ResponseHeadersRead, ct).ConfigureAwait(false);
            if ((int)resp.StatusCode is >= 300 and < 400 && resp.Headers.Location != null)
            {
                current = resp.Headers.Location.IsAbsoluteUri ? resp.Headers.Location : new Uri(current, resp.Headers.Location);
                resp.Dispose();
                continue;
            }
            return resp;
        }
        return null;
    }

    private object BuildCurrentStatus(AiPackManifest manifest, AiPackDefinition pack)
    {
        long total = manifest.TotalBytesWithRequired(pack);
        if (AiPackStore.IsReadyWithRequired(manifest, pack))
            return AiPackStore.BuildStatusPayload(pack, "ready", total, total, AiPackStore.InstalledBytesWithRequired(manifest, pack));
        long done = AiPackStore.BytesDoneWithRequired(manifest, pack);
        if (_liveStates.TryGetValue(pack.PackId, out string live)
            && (live is "queued" or "downloading" or "verifying" or "paused"))
            return AiPackStore.BuildStatusPayload(pack, live, done, total, 0L);
        return AiPackStore.BuildStatusPayload(pack, AiPackStore.HasPartFiles(manifest, pack) ? "paused" : "absent", done, total, 0L);
    }

    private void Emit(AiPackDefinition pack, string state, long done, long total, long installed, string err = null)
    {
        _liveStates[pack.PackId] = state;
        _dispatch(ProgressEvent, AiPackStore.BuildStatusPayload(pack, state, done, total, installed, err));
    }

    private void EmitFailure(AiPackManifest manifest, AiPackDefinition pack, long total, string err) =>
        Emit(pack, err == "hash_mismatch" ? "corrupt" : "error", AiPackStore.BytesDoneWithRequired(manifest, pack), total, 0L, err);

    private void CancelExisting(string packId)
    {
        if (_activeCts.TryRemove(packId, out var prev)) { try { prev.Cancel(); } catch { } prev.Dispose(); }
    }
}
