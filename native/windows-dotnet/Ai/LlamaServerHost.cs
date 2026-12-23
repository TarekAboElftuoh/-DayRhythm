using System;
using System.Diagnostics;
using System.IO;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Security.Cryptography;
using System.Threading;
using System.Threading.Tasks;

namespace DayRhythm.Ai;

internal sealed class LlamaServerHost : IDisposable
{
    private const int JobObjectExtendedLimitInformation = 9;
    private const uint JobObjectLimitKillOnJobClose = 0x2000;
    private const int HealthTimeoutMs = 120_000;

    private readonly object _sync = new object();
    private readonly HttpClient _healthHttp = new HttpClient { Timeout = TimeSpan.FromSeconds(2) };

    private Process _process;
    private IntPtr _jobHandle = IntPtr.Zero;
    private int _port;
    private string _apiKey = "";
    private string _activePackId = "";
    private string _activeVersion = "";
    private bool _disposed;

    internal string ActivePackId { get { lock (_sync) return _activePackId; } }
    internal int Port { get { lock (_sync) return _port; } }
    internal string ApiKey { get { lock (_sync) return _apiKey; } }

    internal bool IsRunningFor(string packId, string version)
    {
        lock (_sync)
            return _process != null && !_process.HasExited
                && string.Equals(_activePackId, packId, StringComparison.Ordinal)
                && string.Equals(_activeVersion, version, StringComparison.Ordinal);
    }

    internal async Task<string> EnsureRunningAsync(AiPackManifest manifest, AiPackDefinition pack, CancellationToken ct)
    {
        if (_disposed) return "engine_unavailable";
        if (pack?.Llm == null || string.IsNullOrWhiteSpace(pack.Llm.Model)) return "pack_not_ready";
        if (!AiPackStore.IsReadyWithRequired(manifest, pack)) return "pack_not_ready";
        if (IsRunningFor(pack.PackId, pack.Version)) return null;

        string serverExe = FindServerExe(manifest, pack);
        string modelPath = Path.Combine(AiPackStore.PackVersionDir(pack), pack.Llm.Model);
        if (string.IsNullOrEmpty(serverExe) || !File.Exists(modelPath)) return "pack_not_ready";

        int port;
        string apiKey;
        lock (_sync)
        {
            if (_disposed) return "engine_unavailable";
            StopLocked();
            port = AllocateLoopbackPort();
            apiKey = Convert.ToHexString(RandomNumberGenerator.GetBytes(24)).ToLowerInvariant();
            if (!StartProcessLocked(serverExe, modelPath, pack.Llm.Ctx, port, apiKey))
            {
                StopLocked();
                return "engine_unavailable";
            }
            _port = port;
            _apiKey = apiKey;
            _activePackId = pack.PackId;
            _activeVersion = pack.Version;
        }

        string failure = await WaitUntilHealthyAsync(port, apiKey, ct).ConfigureAwait(false);
        if (failure == null) return null;
        Stop();
        return ct.IsCancellationRequested ? "aborted" : failure;
    }

    internal void Stop() { lock (_sync) StopLocked(); }

    public void Dispose()
    {
        lock (_sync)
        {
            if (_disposed) return;
            _disposed = true;
            StopLocked();
        }
        _healthHttp.Dispose();
    }

    private bool StartProcessLocked(string exePath, string modelPath, int ctx, int port, string apiKey)
    {
        int threads = Math.Clamp(Environment.ProcessorCount / 2, 2, 8);
        int safeCtx = Math.Clamp(ctx > 0 ? ctx : 2048, 512, 32768);
        var psi = new ProcessStartInfo
        {
            FileName = exePath,
            WorkingDirectory = Path.GetDirectoryName(exePath) ?? AppContext.BaseDirectory,
            Arguments = $"-m \"{modelPath}\" --host 127.0.0.1 --port {port} -c {safeCtx} -t {threads} --parallel 1 --no-webui" +
                        " --jinja --reasoning off --no-prefill-assistant" +
                        " --temp 0.3 --top-p 0.8 --repeat-penalty 1.05 --repeat-last-n 32",
            UseShellExecute = false,
            CreateNoWindow = true,
            RedirectStandardOutput = true,
            RedirectStandardError = true,
        };
        psi.Environment["LLAMA_API_KEY"] = apiKey;
        try
        {
            var proc = Process.Start(psi);
            if (proc == null) return false;
            proc.OutputDataReceived += (_, _) => { };
            proc.ErrorDataReceived += (_, _) => { };
            proc.BeginOutputReadLine();
            proc.BeginErrorReadLine();
            try { proc.PriorityClass = ProcessPriorityClass.BelowNormal; } catch { }
            AttachKillOnCloseJobLocked(proc);
            _process = proc;
            return true;
        }
        catch (Exception ex)
        {
            Debug.WriteLine("[LlamaServerHost] start failed: " + ex.Message);
            return false;
        }
    }

    /// <summary>Null when healthy. An early exit means the model did not load, most often for lack of memory.</summary>
    private async Task<string> WaitUntilHealthyAsync(int port, string apiKey, CancellationToken ct)
    {
        var sw = Stopwatch.StartNew();
        string url = $"http://127.0.0.1:{port}/health";
        while (sw.ElapsedMilliseconds < HealthTimeoutMs && !ct.IsCancellationRequested)
        {
            lock (_sync) { if (_process == null || _process.HasExited) return "model_load_failed"; }
            try
            {
                using var req = new HttpRequestMessage(HttpMethod.Get, url);
                req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", apiKey);
                using var resp = await _healthHttp.SendAsync(req, ct).ConfigureAwait(false);
                if (resp.StatusCode == HttpStatusCode.OK) return null;
            }
            catch (OperationCanceledException) when (ct.IsCancellationRequested) { return "aborted"; }
            catch { }
            try { await Task.Delay(150, ct).ConfigureAwait(false); }
            catch (OperationCanceledException) { return "aborted"; }
        }
        return "start_timeout";
    }

    private void StopLocked()
    {
        if (_process != null)
        {
            try { if (!_process.HasExited) _process.Kill(entireProcessTree: true); } catch { }
            try { _process.Dispose(); } catch { }
            _process = null;
        }
        if (_jobHandle != IntPtr.Zero) { CloseHandle(_jobHandle); _jobHandle = IntPtr.Zero; }
        _port = 0; _apiKey = ""; _activePackId = ""; _activeVersion = "";
    }

    private void AttachKillOnCloseJobLocked(Process proc)
    {
        IntPtr job = CreateJobObject(IntPtr.Zero, null);
        if (job == IntPtr.Zero) return;
        var info = new JOBOBJECT_EXTENDED_LIMIT_INFORMATION
        {
            BasicLimitInformation = new JOBOBJECT_BASIC_LIMIT_INFORMATION { LimitFlags = JobObjectLimitKillOnJobClose },
        };
        int size = Marshal.SizeOf<JOBOBJECT_EXTENDED_LIMIT_INFORMATION>();
        IntPtr ptr = Marshal.AllocHGlobal(size);
        try
        {
            Marshal.StructureToPtr(info, ptr, false);
            if (SetInformationJobObject(job, JobObjectExtendedLimitInformation, ptr, (uint)size)
                && AssignProcessToJobObject(job, proc.Handle))
            { _jobHandle = job; job = IntPtr.Zero; }
        }
        finally
        {
            Marshal.FreeHGlobal(ptr);
            if (job != IntPtr.Zero) CloseHandle(job);
        }
    }

    private static string FindServerExe(AiPackManifest manifest, AiPackDefinition pack)
    {
        foreach (var req in manifest.RequiredForWindows(pack))
        {
            string dir = AiPackStore.ExtractedDir(req);
            if (!Directory.Exists(dir)) continue;
            string exe = Directory.EnumerateFiles(dir, "llama-server.exe", SearchOption.AllDirectories).FirstOrDefault();
            if (!string.IsNullOrEmpty(exe)) return exe;
        }
        return null;
    }

    private static int AllocateLoopbackPort()
    {
        using var listener = new TcpListener(IPAddress.Loopback, 0);
        listener.Start();
        return ((IPEndPoint)listener.LocalEndpoint).Port;
    }

    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] private static extern IntPtr CreateJobObject(IntPtr lpJobAttributes, string lpName);
    [DllImport("kernel32.dll")] private static extern bool SetInformationJobObject(IntPtr hJob, int infoType, IntPtr lpJobObjectInfo, uint cbJobObjectInfoLength);
    [DllImport("kernel32.dll")] private static extern bool AssignProcessToJobObject(IntPtr hJob, IntPtr hProcess);
    [DllImport("kernel32.dll")] private static extern bool CloseHandle(IntPtr hObject);

    [StructLayout(LayoutKind.Sequential)]
    private struct JOBOBJECT_BASIC_LIMIT_INFORMATION
    {
        public long PerProcessUserTimeLimit, PerJobUserTimeLimit;
        public uint LimitFlags;
        public UIntPtr MinimumWorkingSetSize, MaximumWorkingSetSize;
        public uint ActiveProcessLimit;
        public UIntPtr Affinity;
        public uint PriorityClass, SchedulingClass;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct IO_COUNTERS
    {
        public ulong ReadOperationCount, WriteOperationCount, OtherOperationCount;
        public ulong ReadTransferCount, WriteTransferCount, OtherTransferCount;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct JOBOBJECT_EXTENDED_LIMIT_INFORMATION
    {
        public JOBOBJECT_BASIC_LIMIT_INFORMATION BasicLimitInformation;
        public IO_COUNTERS IoInfo;
        public UIntPtr ProcessMemoryLimit, JobMemoryLimit, PeakProcessMemoryUsed, PeakJobMemoryUsed;
    }
}
