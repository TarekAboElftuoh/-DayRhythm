using System;
using System.Diagnostics;
using System.IO;
using System.Net;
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
        private bool _canSendSpircAlerts;
        // Firebase ID token from the signed-in page. Kept in memory only: it opens the whole account.
        private (string Uid, string Token) _firebaseToken;
        private string _refusedToken;
        private long? _lastPhoneFrameAt;

        internal void SetSpircAccount(string configuredUrl, string uid)
        {
            if (_disposed) return;
            var connection = ResolveSpircConnection(configuredUrl, uid);
            CancellationTokenSource previous;
            CancellationToken token = default;
            lock (_recoveryLock)
            {
                if (_disposed) return;
                previous = _spircAccount;
                _spircAccount = connection.HasValue ? CancellationTokenSource.CreateLinkedTokenSource(_updateToken) : null;
                if (_spircAccount != null) token = _spircAccount.Token;
                AbortActiveWebSocket();
                _activeWs = null;
            }
            CancelAndDispose(previous);
            if (connection is { } next)
                _ = Task.Run(() => RunPersistentWebSocketLoopAsync(next.Endpoint, next.Uid, next.CanSendAlerts, next.AuthToken, token));
            else
                _onWsStatusChanged?.Invoke(string.IsNullOrWhiteSpace(configuredUrl)
                    ? "غير مفعّلة (لا يوجد حساب)" : "رابط المزامنة غير صالح");
        }

        /** The page sends a token at sign-in and after every renewal. An open socket is left alone. */
        internal void SetSpircFirebaseToken(string uid, string token)
        {
            if (_disposed || string.IsNullOrEmpty(uid) || string.IsNullOrWhiteSpace(token)) return;
            lock (_recoveryLock)
            {
                if (_firebaseToken == (uid, token)) return;
                _firebaseToken = (uid, token);
                if (_activeWs?.State == WebSocketState.Open && _activeSpircUid == uid) return;
            }
            SignalWsWakeup();
        }

        private static bool IsOwnBroker(Uri endpoint) =>
            endpoint.Scheme == "wss" && string.Equals(endpoint.Host, new Uri(DefaultSpircEndpoint).Host, StringComparison.OrdinalIgnoreCase);

        /** Null = no usable token yet: wait for the page to send one instead of dialing. */
        private string NextSpircToken(Uri endpoint, string uid, string urlToken)
        {
            if (!IsOwnBroker(endpoint)) return urlToken == _refusedToken ? null : urlToken;
            lock (_recoveryLock)
                return _firebaseToken.Uid == uid && _firebaseToken.Token != _refusedToken ? _firebaseToken.Token : null;
        }

        private static ClientWebSocket CreateSpircSocket(string authToken)
        {
            var ws = new ClientWebSocket();
            ws.Options.KeepAliveInterval = PingInterval;
            ws.Options.CollectHttpResponseDetails = true;
            if (!string.IsNullOrEmpty(authToken)) ws.Options.SetRequestHeader("Authorization", "Bearer " + authToken);
            return ws;
        }

        /** 401/403: the same token is not sent again. */
        private void NoteSpircRefusal(ClientWebSocket ws, string authToken)
        {
            if (ws.HttpStatusCode is HttpStatusCode.Unauthorized or HttpStatusCode.Forbidden) _refusedToken = authToken;
        }

        private async Task WaitForSpircTokenAsync(CancellationToken wakeup)
        {
            _onWsStatusChanged?.Invoke("المزامنة عبر السحابة");
            try { await Task.Delay(Timeout.Infinite, wakeup).ConfigureAwait(false); }
            catch (OperationCanceledException) { }
        }

        private static (Uri Endpoint, string Uid, bool CanSendAlerts, string AuthToken)? ResolveSpircConnection(string configuredUrl, string uid)
        {
            bool hasAccount = !string.IsNullOrEmpty(uid);
            if (!hasAccount && string.IsNullOrWhiteSpace(configuredUrl)) return null;
            string url = string.IsNullOrWhiteSpace(configuredUrl) ? DefaultSpircEndpoint : configuredUrl;
            if (!Uri.TryCreate(url, UriKind.Absolute, out var endpoint) || endpoint.Scheme != "wss") return null; // a token never travels unencrypted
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
            return (builder.Uri, uid, hasAccount && endpoint.Scheme == "wss", tokenFromQuery);
        }

        private void ForwardSpircFrame(ClientWebSocket ws, string uid, Uri endpoint, MemoryStream frame)
        {
            int length = (int)frame.Length;
            byte[] bytes = frame.GetBuffer();
            bool phoneReconnected = false;
            lock (_recoveryLock)
            {
                if (!ReferenceEquals(ws, _activeWs)) return;
                if (SpircAlertFrames.IsPhoneTelemetry(bytes.AsSpan(0, length)))
                {
                    long now = Environment.TickCount64;
                    phoneReconnected = _lastPhoneFrameAt is not long seen || now - seen > PhoneReachabilityMs;
                    _lastPhoneFrameAt = now;
                }
            }
            if (phoneReconnected) _onPhoneReachable?.Invoke();
            string b64 = Convert.ToBase64String(bytes, 0, length);
            _onWsMessageReceived?.Invoke(JsonSerializer.Serialize(new { uid, socketUrl = endpoint.AbsoluteUri, spircFrameB64 = b64 }));
        }

        internal async Task<bool> TrySendAlertAsync(string uid, NativeAlertPayload alert, bool handoff)
        {
            ClientWebSocket ws;
            lock (_recoveryLock)
            {
                ws = _activeWs;
                if (_disposed || !_canSendSpircAlerts || string.IsNullOrEmpty(uid) || uid != _activeSpircUid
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
                ValueTask send;
                lock (_recoveryLock)
                {
                    if (_disposed || !ReferenceEquals(ws, _activeWs)) throw new OperationCanceledException();
                    send = ws.SendAsync(bytes.AsMemory(), type, true, token);
                }
                await send.ConfigureAwait(false);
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
