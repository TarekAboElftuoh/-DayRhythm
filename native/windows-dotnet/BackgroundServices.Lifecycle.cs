using System;
using System.Diagnostics;
using System.IO;
using System.IO.Compression;
using System.Net.Http;
using System.Net.NetworkInformation;
using System.Net.WebSockets;
using System.Text;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;

namespace DayRhythm
{
    internal sealed partial class BackgroundServices : IDisposable
    {
        private readonly HttpClient _http;
        private readonly CancellationTokenSource _cts = new CancellationTokenSource();
        private readonly CancellationToken _updateToken;
        private const long UpdateCheckCooldownMs = 5 * 60_000L;
        private readonly object _updateCheckLock = new object();
        private long _lastAutomaticUpdateCheckMs = -UpdateCheckCooldownMs;
        private readonly Action<string> _onWsStatusChanged;
        private readonly Action<string> _onWsMessageReceived;
        private readonly Action<ReleaseUpdateInfo> _onUpdateAvailable;
        private readonly Action _onNetworkRecovered;
        private readonly Action _onPhoneReachable;
        private bool _eventsHooked;
        private volatile bool _disposed;
        internal CancellationToken ShutdownToken => _updateToken;

        public BackgroundServices(
            Action<string> onWsStatusChanged,
            Action<string> onWsMessageReceived,
            Action<ReleaseUpdateInfo> onUpdateAvailable,
            Action onNetworkRecovered, Action onPhoneReachable)
        {
            _onWsStatusChanged = onWsStatusChanged;
            _onWsMessageReceived = onWsMessageReceived;
            _onUpdateAvailable = onUpdateAvailable;
            _onNetworkRecovered = onNetworkRecovered;
            _onPhoneReachable = onPhoneReachable;
            _updateToken = _cts.Token;

            _http = new HttpClient { Timeout = TimeSpan.FromSeconds(15) };
            _http.DefaultRequestHeaders.UserAgent.ParseAdd("DayRhythm-Windows/" + AppConfig.GetVersionString());
            _http.DefaultRequestHeaders.Accept.ParseAdd("application/vnd.github+json");
        }

        public void Start(string remoteWsUrl, string uid)
        {
            HookSystemRecoveryEvents();
            RequestAutomaticUpdateCheck();
            _ = RunPeriodicUpdateLoopAsync();

            SetSpircAccount(remoteWsUrl, uid);
        }

        public void RequestAutomaticUpdateCheck() => _ = CheckForUpdatesAutomaticallyAsync();

        private Task CheckForUpdatesAutomaticallyAsync()
        {
            lock (_updateCheckLock)
            {
                long now = Environment.TickCount64;
                if (_updateToken.IsCancellationRequested || now - _lastAutomaticUpdateCheckMs < UpdateCheckCooldownMs)
                    return Task.CompletedTask;
                _lastAutomaticUpdateCheckMs = now;
            }
            return CheckForUpdateAsync(token: _updateToken);
        }

        private async Task RunPeriodicUpdateLoopAsync()
        {
            using var timer = new PeriodicTimer(TimeSpan.FromHours(1));
            try
            {
                while (await timer.WaitForNextTickAsync(_updateToken).ConfigureAwait(false))
                    await CheckForUpdatesAutomaticallyAsync().ConfigureAwait(false);
            }
            catch (OperationCanceledException) when (_updateToken.IsCancellationRequested) { }
        }

        private void HookSystemRecoveryEvents()
        {
            if (_eventsHooked) return;
            _eventsHooked = true;
            try
            {
                NetworkChange.NetworkAvailabilityChanged += OnNetworkAvailabilityChanged;
            }
            catch
            {
                // Non-fatal if OS rejects event subscription
            }
        }

        private void OnNetworkAvailabilityChanged(object sender, NetworkAvailabilityEventArgs e)
        {
            if (_disposed) return;
            if (!e.IsAvailable)
            {
                AbortActiveWebSocket();
                _onWsStatusChanged?.Invoke("بانتظار عودة الإنترنت...");
                return;
            }
            TriggerImmediateAutoRecovery();
        }

        internal void PauseForSuspend()
        {
            if (!_disposed) AbortActiveWebSocket();
        }

        public void TriggerImmediateAutoRecovery()
        {
            if (_disposed) return;
            AbortActiveWebSocket();
            SignalWsWakeup();
            _onNetworkRecovered?.Invoke();
        }

        public void Dispose()
        {
            CancellationTokenSource wakeup, account;
            lock (_recoveryLock)
            {
                if (_disposed) return;
                _disposed = true;
                wakeup = _wsWakeupCts;
                _wsWakeupCts = null;
                account = _spircAccount;
                _spircAccount = null;
            }

            if (_eventsHooked)
            {
                try
                {
                    NetworkChange.NetworkAvailabilityChanged -= OnNetworkAvailabilityChanged;
                }
                catch (Exception ex) { Debug.WriteLine("[BackgroundServices] system event unsubscribe failed: " + ex.Message); }
                _eventsHooked = false;
            }

            AbortActiveWebSocket();

            try
            {
                _cts.Cancel();
                CancelAndDispose(account);
                CancelAndDispose(wakeup);
                _http.Dispose();
                _cts.Dispose();
            }
            catch (Exception ex) { Debug.WriteLine("[BackgroundServices] dispose cleanup failed: " + ex.Message); }
        }
    }
}
