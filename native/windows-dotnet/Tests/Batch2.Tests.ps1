$ErrorActionPreference = 'Stop'
$nativeDir = Split-Path -Parent $PSScriptRoot
$sourceFiles = @(
    'AlertPresenceCoordinator.cs', 'NativeAlertPayload.cs', 'OtaReleaseStore.cs',
    'SpircWebSocketService.cs', 'SpircAlertTransport.cs', 'SpircAlertFrames.cs', 'GitHubOtaUpdater.cs', 'UpdateSignatureVerifier.cs',
    'UpdateQuietWindow.cs'
)
$imports = [System.Collections.Generic.HashSet[string]]::new()
$sources = foreach ($file in $sourceFiles) {
    $lines = Get-Content -LiteralPath (Join-Path $nativeDir $file)
    ($lines | Where-Object {
        if ($_ -match '^using .*;$') { [void]$imports.Add($_); return $false }
        return $true
    }) -join "`n"
}
$harness = @'
namespace DayRhythm
{
    public static class Batch2Tests
    {
        private static void Check(bool condition, string message)
        {
            if (!condition) throw new Exception(message);
        }

        public static string Run(string dataDir)
        {
            AppConfig.DataDir = dataDir;
            var form = new MainForm();
            form.CheckOverdueQueue();
            form.CheckLockedQueue().GetAwaiter().GetResult();
            var services = new BackgroundServices();
            services.CheckWakeupTokens();
            var webOnly = new ReleaseUpdateInfo { RequiresNativeUpdate = false };
            Check(!services.DownloadAndLaunchUpdateAsync(webOnly).GetAwaiter().GetResult(), "Web OTA must never enter native installation.");
            BackgroundServices.CheckOta();
            CheckSpircFrames();
            CheckReleaseSources();
            CheckQuietWindow();
            return "Windows Batch 2: overdue queue, locked handoff, wakeup token swap, OTA validation, rollback, promotion, the installer guard and release sources passed.";
        }

        private static void CheckReleaseSources()
        {
            const string asset = "/releases/download/v3.0.7/dayrhythm-web-ota.zip";
            foreach (string repo in new[] { AppConfig.GithubRepo, "TarekAboElftuoh/-DayRhythm" })
                Check(UpdateSignatureVerifier.IsTrustedReleaseAssetUrl("https://github.com/" + repo + asset, ".zip"), "Own release refused: " + repo);
            foreach (string repo in new[] { "test/repo-evil", "someone/-DayRhythm", "x/test/repo" })
                Check(!UpdateSignatureVerifier.IsTrustedReleaseAssetUrl("https://github.com/" + repo + asset, ".zip"), "Foreign release accepted: " + repo);
        }

        private static void CheckQuietWindow()
        {
            const long now = 1800000000000L;
            Check(!UpdateQuietWindow.IsQuiet(now, true, new long[0]), "Installed over an alert.");
            Check(!UpdateQuietWindow.IsQuiet(now, false, new[] { now + UpdateQuietWindow.QuietMs }), "Installed just before an alert.");
            Check(!UpdateQuietWindow.IsQuiet(now, false, new[] { now - 30000L }), "Installed on a just-due alert.");
            Check(UpdateQuietWindow.IsQuiet(now, false, new[] { 0L, now - 300000L, now + UpdateQuietWindow.QuietMs + 1 }), "Quiet time refused.");
            var state = new CapsuleStatePayload { targetEpochMs = 1, secondaryTargetEpochMs = 2, upcomingQueue = new[] { new CapsuleQueueItem { targetEpochMs = 3 } } };
            Check(UpdateQuietWindow.Targets(state).Length == 3, "A reminder target was ignored.");
        }

        internal static void Assert(bool condition, string message) => Check(condition, message);

        // Golden bytes printed by the removed C++ encoder (dr_spirc_encode) for the same inputs.
        private static void CheckSpircFrames()
        {
            const ulong now = 1795560000000UL;
            string Hex(byte[] bytes) => Convert.ToHexString(bytes).ToLowerInvariant();

            byte[] small = System.Text.Encoding.UTF8.GetBytes("{\"a\":1}");
            Check(Hex(SpircAlertFrames.EncodeFrame(1, "alarm_trigger", "win_native_test", "op1", now, small)) ==
                "080110011805220d616c61726d5f747269676765722a0f77696e5f6e61746976655f7465737432036f7031" +
                "388094ddfda034408094ddfda03452077b2261223a317d", "Upsert frame changed on the wire.");

            string words = string.Concat(System.Linq.Enumerable.Repeat("\u062f\u0648\u0627\u0621", 40));
            byte[] big = System.Text.Encoding.UTF8.GetBytes("{\"t\":\"" + words + "\"}");
            Check(Hex(SpircAlertFrames.EncodeFrame(3, "alarm_dismiss", "win_native_test", "op2", now, big)) ==
                "080110031805220d616c61726d5f6469736d6973732a0f77696e5f6e61746976655f7465737432036f7032" +
                "388094ddfda034408094ddfda03452c802" + Hex(big), "Long Arabic dismiss frame changed on the wire.");

            Check(Hex(SpircAlertFrames.EncodeFrame(0, "", "c", "", 0, Array.Empty<byte>())) == "080118052a0163",
                "Zero and empty fields must stay off the wire.");
        }
    }

    internal sealed class CapsuleQueueItem { public long targetEpochMs { get; set; } }
    internal sealed class CapsuleStatePayload
    {
        public long targetEpochMs { get; set; }
        public long secondaryTargetEpochMs { get; set; }
        public CapsuleQueueItem[] upcomingQueue { get; set; }
    }

    internal sealed partial class MainForm
    {
        private readonly TestPresence _presence = new();
        private readonly TestTransport _bgServices = new();
        private readonly TestSettings _settings = new();
        private readonly object _webViewEnv = new();
        private TestCard _activeScreenAlert;
        private BackgroundServices.OtaRelease _otaTrial => null;
        private bool _isQuitting => false;
        private bool Disposing => false;
        private bool IsDisposed => false;
        private void CloseActiveScreenAlert() => _activeScreenAlert = null;
        private void ShowSecondaryMonitorAlert(NativeAlertPayload payload) => _activeScreenAlert = new(this, payload);
        private Task<bool> TryDispatchAppEventAsync(string name, object detail) => Task.FromResult(true);

        public void CheckOverdueQueue()
        {
            var water = new NativeAlertPayload { id = "water" };
            RouteNativeAlert(water);
            RouteNativeAlert(new NativeAlertPayload { id = "prayer", category = "prayer" });
            RouteNativeAlert(new NativeAlertPayload { id = "dose", isMedication = true });
            RouteNativeAlert(new NativeAlertPayload { id = "dose", isMedication = true });
            Batch2Tests.Assert(_activeScreenAlert.Payload == water, "A new alert replaced the active card.");
            CloseActiveScreenAlert();
            ResumeHeldAlert();
            Batch2Tests.Assert(_activeScreenAlert.Payload.id == "dose", "Medication must go first.");
            CloseActiveScreenAlert();
            ResumeHeldAlert();
            Batch2Tests.Assert(_activeScreenAlert.Payload.id == "prayer", "Prayer alert was lost or dose duplicated.");
            CloseActiveScreenAlert();
            ResumeHeldAlert();
            Batch2Tests.Assert(_activeScreenAlert == null, "Queue should be drained.");
        }

        public async Task CheckLockedQueue()
        {
            _presence.Locked = true;
            RouteNativeAlert(new NativeAlertPayload { occurrenceKey = "unreachable-phone" });
            Batch2Tests.Assert(_activeScreenAlert == null && _heldAlerts.Count == 1, "Locked fallback must wait.");
            Batch2Tests.Assert(_heldAlerts[0].ExpiresAt == null, "Lock time must not expire held cards.");

            var send = new TaskCompletionSource<bool>();
            _bgServices.Handoff = send.Task;
            var pending = new NativeAlertPayload { occurrenceKey = "pending-handoff", category = "prayer" };
            RouteNativeAlert(pending);
            _presence.Locked = false;
            ReconcileAlertPresence();
            Batch2Tests.Assert(_activeScreenAlert.Payload.occurrenceKey == "unreachable-phone", "Unlock must skip a pending handoff.");
            CloseActiveScreenAlert();
            ResumeHeldAlert();
            Batch2Tests.Assert(_activeScreenAlert == null, "The pending handoff must not show locally.");
            send.SetResult(true);
            await send.Task;
            ResumeHeldAlert();
            Batch2Tests.Assert(_activeScreenAlert == null && _heldAlerts.Count == 0, "Successful handoff must remove the held card.");
        }

        private sealed class TestTransport
        {
            internal Task<bool> Handoff;
            internal Task<bool> TrySendAlertAsync(string uid, NativeAlertPayload alert, bool handoff) =>
                Handoff ?? Task.FromResult(false);
        }
        private sealed class TestSettings { internal string SyncUid => "test-account"; }
        private sealed class TestPresence { internal bool Locked; internal bool Presenting => false; }
        private sealed record TestCard(MainForm Owner, NativeAlertPayload Payload)
        {
            internal bool MaskPrivateText => false;
            internal void Close() => Owner.CloseActiveScreenAlert();
        }
    }

    internal sealed partial class BackgroundServices
    {
        private readonly HttpClient _http = new();
        private readonly CancellationToken _updateToken = CancellationToken.None;
        internal CancellationToken ShutdownToken => _updateToken;
        private Action<ReleaseUpdateInfo> _onUpdateAvailable => null;
        private bool _disposed => false;
        private Action _onNetworkRecovered => null;
        private Action _onPhoneReachable => null;
        private Action<string> _onWsStatusChanged => null;
        private Action<string> _onWsMessageReceived => null;
        internal void CheckWakeupTokens()
        {
            using var account = new CancellationTokenSource();
            _spircAccount = account;
            using var waking = LinkWakeup(account.Token);
            bool callbackRan = false;
            using var onCancel = waking.Token.Register(() =>
            {
                using var next = LinkWakeup(account.Token);
                callbackRan = !next.IsCancellationRequested;
            });
            SignalWsWakeup();
            Batch2Tests.Assert(waking.IsCancellationRequested && callbackRan, "The next wake token must be published before canceling the old one.");
        }

        internal static void CheckOta()
        {
            string oldDir = Path.Combine(GetOtaReleasesRoot(), "old");
            WriteBundle(oldDir);
            File.WriteAllText(Path.Combine(AppConfig.DataDir, "ota_version.txt"), "2.0.0");
            File.WriteAllText(Path.Combine(AppConfig.DataDir, "ota_active_release.txt"), "old");
            Batch2Tests.Assert(GetEffectiveLocalVersion() == "2.0.0", "Legacy OTA version must migrate.");

            var broken = new OtaRelease("broken", "2.1.0", "v2.1.0");
            WriteBundle(broken.DirectoryPath);
            File.Delete(Path.Combine(broken.DirectoryPath, "assets", "entry.js"));
            Batch2Tests.Assert(!IsValidWebBundle(broken.DirectoryPath), "A missing entry chunk must fail validation.");
            StageOta(broken, CancellationToken.None);
            Batch2Tests.Assert(BeginOtaBoot() == null && IsOtaTagRejected(broken.Tag), "Broken bundle must roll back and be rejected.");
            Batch2Tests.Assert(Directory.Exists(oldDir) && GetEffectiveLocalVersion() == "2.0.0", "Rollback must preserve the old bundle.");

            var interrupted = new OtaRelease("interrupted", "2.2.0", "v2.2.0");
            WriteBundle(interrupted.DirectoryPath);
            StageOta(interrupted, CancellationToken.None);
            Batch2Tests.Assert(BeginOtaBoot() == interrupted, "Candidate must start a trial.");
            Batch2Tests.Assert(BeginOtaBoot() == null && IsOtaTagRejected(interrupted.Tag), "Restart during a trial must roll back.");

            var healthy = new OtaRelease("healthy", "2.3.0", "v2.3.0");
            WriteBundle(healthy.DirectoryPath);
            StageOta(healthy, CancellationToken.None);
            Batch2Tests.Assert(BeginOtaBoot() == healthy && Directory.Exists(oldDir), "Trial must preserve the confirmed bundle.");
            Batch2Tests.Assert(FinishOtaBoot(healthy, ready: true), "Healthy candidate must be promoted.");
            Batch2Tests.Assert(GetEffectiveLocalVersion() == healthy.Version && !Directory.Exists(oldDir), "Promotion should retire the previous bundle.");
        }

        private static void WriteBundle(string directory)
        {
            Directory.CreateDirectory(Path.Combine(directory, "assets"));
            File.WriteAllText(Path.Combine(directory, "assets", "entry.js"), "export {}");
            File.WriteAllText(Path.Combine(directory, "index.html"), "<script type='module' src='./assets/entry.js'></script>");
        }
    }

    internal static class AppConfig
    {
        internal static string DataDir;
        internal static string GithubRepo => "test/repo";
        internal static string GetNativeRev() => "";
        internal static string GetDataDir() => DataDir;
        internal static string GetVersionString() => "1.0.0";
        internal static object LoadSettings() => null;
    }
}
'@
$testRoot = [System.IO.Directory]::CreateTempSubdirectory('dayrhythm-batch2-').FullName
try {
    Add-Type -TypeDefinition ((@($imports) + $sources + $harness) -join "`n")
    [DayRhythm.Batch2Tests]::Run($testRoot)
}
finally {
    [System.IO.Directory]::Delete($testRoot, $true)
}
