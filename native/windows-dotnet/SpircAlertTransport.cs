using System;
using System.Diagnostics;
using System.IO;
using System.Net.WebSockets;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System.Web;

namespace DayRhythm
{
    internal sealed partial class BackgroundServices
    {
        private const string DefaultSpircEndpoint = "wss://dayrhythm-spirc-broker.tarek13us.workers.dev/ws";
        private const long PhoneReachabilityMs = 120_000;
        private readonly SemaphoreSlim _spircSendGate = new(1, 1);
        private CancellationTokenSource _spircAccount;
        private ClientWebSocket _activeWs;
        private string _activeSpircUid;
        private string _spircAuthToken;
        private bool _canSendSpircAlerts;
        private long? _lastPhoneFrameAt;

        internal void SetSpircAccount(string configuredUrl, string uid)
        {
            _spircAccount?.Cancel();
            _spircAccount?.Dispose();
            _spircAccount = null;
            AbortActiveWebSocket();

            bool hasAccount = !string.IsNullOrEmpty(uid);
            if (!hasAccount && string.IsNullOrWhiteSpace(configuredUrl))
            {
                _onWsStatusChanged?.Invoke("متصل 24/7 (Firestore لحظي)");
                return;
            }

            string url = string.IsNullOrWhiteSpace(configuredUrl) ? DefaultSpircEndpoint : configuredUrl;
            if (!Uri.TryCreate(url, UriKind.Absolute, out var endpoint) || endpoint.Scheme is not ("ws" or "wss")) return;
            var builder = new UriBuilder(endpoint);
            var query = HttpUtility.ParseQueryString(builder.Query);
            string tokenFromQuery = query["token"]?.Trim() ?? "";
            if (!string.IsNullOrEmpty(tokenFromQuery)) query.Remove("token");
            if (hasAccount && endpoint.Scheme == "wss")
            {
                if (builder.Path == "/") builder.Path = "/ws";
                query["uid"] = uid;
                builder.Query = query.ToString();
            }
            else
            {
                uid = query["uid"];
                if (!string.IsNullOrEmpty(tokenFromQuery)) builder.Query = query.ToString();
            }
            string configuredToken = AppConfig.GetSpircAuthToken(AppConfig.LoadSettings());
            _spircAuthToken = !string.IsNullOrEmpty(configuredToken) ? configuredToken : tokenFromQuery;
            bool canSendAlerts = hasAccount && endpoint.Scheme == "wss";
            _spircAccount = CancellationTokenSource.CreateLinkedTokenSource(_cts.Token);
            CancellationToken token = _spircAccount.Token;
            _ = Task.Run(() => RunPersistentWebSocketLoopAsync(builder.Uri, uid, canSendAlerts, token));
        }

        private void ForwardSpircFrame(ClientWebSocket ws, string uid, Uri endpoint, MemoryStream frame)
        {
            int length = (int)frame.Length;
            byte[] bytes = frame.GetBuffer();
            if (SpircAlertFrames.IsPhoneTelemetry(bytes.AsSpan(0, length)))
            {
                lock (_recoveryLock)
                {
                    if (ReferenceEquals(ws, _activeWs)) _lastPhoneFrameAt = Environment.TickCount64;
                }
            }
            string b64 = Convert.ToBase64String(bytes, 0, length);
            _onWsMessageReceived?.Invoke(JsonSerializer.Serialize(new { uid, socketUrl = endpoint.AbsoluteUri, spircFrameB64 = b64 }));
        }

        internal async Task<bool> TrySendAlertAsync(string uid, NativeAlertPayload alert, bool handoff)
        {
            ClientWebSocket ws;
            lock (_recoveryLock)
            {
                ws = _activeWs;
                if (!_canSendSpircAlerts || string.IsNullOrEmpty(uid) || uid != _activeSpircUid
                    || ws?.State != WebSocketState.Open) return false;
                if (handoff && (_lastPhoneFrameAt is not long seen || Environment.TickCount64 - seen > PhoneReachabilityMs))
                    return false;
            }
            try
            {
                long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                byte[] frame = handoff ? SpircAlertFrames.Trigger(alert, now) : SpircAlertFrames.Dismiss(alert, now);
                using var timeout = new CancellationTokenSource(TimeSpan.FromSeconds(2));
                await SendSpircAsync(ws, frame, WebSocketMessageType.Binary, timeout.Token).ConfigureAwait(false);
                return true;
            }
            catch (Exception ex) when (ex is WebSocketException or OperationCanceledException or InvalidOperationException
                or BadImageFormatException or EntryPointNotFoundException)
            {
                Debug.WriteLine("[Spirc] Alert send failed: " + ex.Message);
                return false;
            }
        }

        private async Task SendSpircAsync(ClientWebSocket ws, byte[] bytes, WebSocketMessageType type, CancellationToken token)
        {
            await _spircSendGate.WaitAsync(token).ConfigureAwait(false);
            try
            {
                lock (_recoveryLock)
                {
                    if (!ReferenceEquals(ws, _activeWs)) throw new OperationCanceledException();
                }
                await ws.SendAsync(bytes.AsMemory(), type, true, token).ConfigureAwait(false);
            }
            finally { _spircSendGate.Release(); }
        }

        private async Task CloseSpircOutputAsync(ClientWebSocket ws, CancellationToken token)
        {
            await _spircSendGate.WaitAsync(token).ConfigureAwait(false);
            try
            {
                await ws.CloseOutputAsync(WebSocketCloseStatus.NormalClosure, "reset", token).ConfigureAwait(false);
            }
            finally { _spircSendGate.Release(); }
        }
    }
}
