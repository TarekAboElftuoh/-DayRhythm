using System;
using System.Diagnostics;
using System.IO;
using System.Net.WebSockets;
using System.Text;
using System.Threading;
using System.Threading.Tasks;

namespace DayRhythm
{
    internal sealed partial class BackgroundServices
    {
        private const int BaseBackoffMs = 1000;
        private const int MaxBackoffMs = 30000;
        private static readonly TimeSpan ConnectTimeout = TimeSpan.FromSeconds(10);
        private static readonly TimeSpan PingInterval = TimeSpan.FromSeconds(25);
        private static readonly TimeSpan ReceiveLivenessTimeout = TimeSpan.FromSeconds(55);
        private const int MaxWsMessageBytes = 1024 * 1024;
        private readonly object _recoveryLock = new object();
        private readonly Random _jitterRng = new Random();

        private CancellationTokenSource _wsWakeupCts = new CancellationTokenSource();

        private void AbortActiveWebSocket()
        {
            lock (_recoveryLock)
            {
                if (_activeWs != null)
                {
                    try { _activeWs.Abort(); } catch (Exception ex) { Debug.WriteLine("[BackgroundServices] abort of active WebSocket failed: " + ex.Message); }
                }
            }
        }

        private void SignalWsWakeup()
        {
            CancellationTokenSource previous;
            lock (_recoveryLock)
            {
                if (_disposed) return;
                previous = _wsWakeupCts;
                _wsWakeupCts = new CancellationTokenSource();
            }
            CancelAndDispose(previous);
        }

        private static void CancelAndDispose(CancellationTokenSource source)
        {
            if (source == null) return;
            try { source.Cancel(); }
            finally { source.Dispose(); }
        }

        private CancellationTokenSource LinkWakeup(CancellationToken token)
        {
            lock (_recoveryLock)
                return _spircAccount?.Token == token && _wsWakeupCts != null
                    ? CancellationTokenSource.CreateLinkedTokenSource(token, _wsWakeupCts.Token)
                    : CancellationTokenSource.CreateLinkedTokenSource(new CancellationToken(true));
        }

        private int ComputeExponentialBackoffWithJitter(int attempt)
        {
            int shift = Math.Min(Math.Max(0, attempt), 6);
            int exp = Math.Min(MaxBackoffMs, BaseBackoffMs * (1 << shift));
            int maxJitter = Math.Min(1500, (int)(exp * 0.3));
            int jitter;
            lock (_recoveryLock)
            {
                jitter = maxJitter > 0 ? _jitterRng.Next(0, maxJitter) : 0;
            }
            return Math.Min(MaxBackoffMs, exp + jitter);
        }

        private async Task RunPersistentWebSocketLoopAsync(Uri endpoint, string uid, bool canSendAlerts, string urlToken, CancellationToken token)
        {
            int attempt = 0;
            byte[] buffer = new byte[16384];
            byte[] pingPayload = Encoding.UTF8.GetBytes(endpoint.AbsolutePath == "/ws" ? "ping" : "{\"type\":\"ping\"}");

            while (!token.IsCancellationRequested)
            {
                using var wakeup = LinkWakeup(token);
                string authToken = NextSpircToken(endpoint, uid, urlToken);
                if (authToken == null) { await WaitForSpircTokenAsync(wakeup.Token).ConfigureAwait(false); continue; }
                ClientWebSocket ws = CreateSpircSocket(authToken);
                lock (_recoveryLock)
                {
                    if (_spircAccount == null || _spircAccount.Token != token || token.IsCancellationRequested) { ws.Dispose(); return; }
                    _activeWs = ws;
                    _activeSpircUid = uid;
                    _canSendSpircAlerts = canSendAlerts;
                    _lastPhoneFrameAt = null;
                }

                try
                {
                    _onWsStatusChanged?.Invoke(attempt == 0
                        ? "جاري الاتصال بـ WebSocket..."
                        : $"استعادة الاتصال (#{attempt + 1})...");

                    using (var connectCts = CancellationTokenSource.CreateLinkedTokenSource(wakeup.Token))
                    {
                        connectCts.CancelAfter(ConnectTimeout);
                        await ws.ConnectAsync(endpoint, connectCts.Token).ConfigureAwait(false);
                    }

                    bool recoveredFromDrop = attempt > 0;
                    attempt = 0;
                    _onWsStatusChanged?.Invoke("متصل 24/7 ✓");
                    if (recoveredFromDrop) _onNetworkRecovered?.Invoke();

                    using (var sessionCts = CancellationTokenSource.CreateLinkedTokenSource(wakeup.Token))
                    {
                        Task pingLoop = RunHeartbeatPingLoopAsync(ws, pingPayload, sessionCts.Token);

                        try
                        {
                            while (ws.State == WebSocketState.Open && !sessionCts.Token.IsCancellationRequested)
                            {
                                using (CancellationTokenSource recvTimeoutCts = CancellationTokenSource.CreateLinkedTokenSource(sessionCts.Token))
                                {
                                    recvTimeoutCts.CancelAfter(ReceiveLivenessTimeout);
                                    // Accumulate fragments until EndOfMessage (text and binary alike), capped at 1 MB.
                                    using (MemoryStream msgStream = new MemoryStream())
                                    {
                                        WebSocketReceiveResult result;
                                        bool tooLarge = false;
                                        do
                                        {
                                            result = await ws.ReceiveAsync(
                                                new ArraySegment<byte>(buffer),
                                                recvTimeoutCts.Token
                                            ).ConfigureAwait(false);

                                            if (result.MessageType == WebSocketMessageType.Close) break;
                                            if (!tooLarge && msgStream.Length + result.Count <= MaxWsMessageBytes)
                                                msgStream.Write(buffer, 0, result.Count);
                                            else
                                                tooLarge = true;
                                        }
                                        while (!result.EndOfMessage);

                                        if (result.MessageType == WebSocketMessageType.Close) break;
                                        if (tooLarge || msgStream.Length == 0) continue;

                                        if (result.MessageType == WebSocketMessageType.Text)
                                        {
                                            string msg = Encoding.UTF8.GetString(msgStream.GetBuffer(), 0, (int)msgStream.Length);
                                            string trimmed = msg.Trim();
                                            if (trimmed != "pong" && !msg.Contains("\"pong\""))
                                            {
                                                _onWsMessageReceived?.Invoke(msg);
                                            }
                                        }
                                        else if (result.MessageType == WebSocketMessageType.Binary)
                                        {
                                            ForwardSpircFrame(ws, uid, endpoint, msgStream);
                                        }
                                    }
                                }
                            }
                        }
                        finally
                        {
                            sessionCts.Cancel();
                            try { await pingLoop.ConfigureAwait(false); } catch (Exception ex) { Debug.WriteLine("[BackgroundServices] ping loop ended with error: " + ex.Message); }
                        }
                    }
                }
                catch
                {
                    NoteSpircRefusal(ws, authToken);
                    if (!token.IsCancellationRequested) _onWsStatusChanged?.Invoke("جاري استعادة الاتصال...");
                }
                finally
                {
                    lock (_recoveryLock)
                    {
                        if (ReferenceEquals(_activeWs, ws)) _activeWs = null;
                    }
                    try
                    {
                        if (ws.State == WebSocketState.Open || ws.State == WebSocketState.CloseReceived)
                        {
                            using (CancellationTokenSource closeCts = new CancellationTokenSource(1500))
                            {
                                    await CloseSpircOutputAsync(ws, closeCts.Token).ConfigureAwait(false);
                            }
                        }
                        else
                        {
                            ws.Abort();
                        }
                    }
                    catch
                    {
                        try { ws.Abort(); } catch (Exception ex) { Debug.WriteLine("[BackgroundServices] WebSocket abort after failed close failed: " + ex.Message); }
                    }
                    await _spircSendGate.WaitAsync().ConfigureAwait(false);
                    try { lock (_recoveryLock) ws.Dispose(); }
                    finally { _spircSendGate.Release(); }
                }

                if (token.IsCancellationRequested) break;

                int delayMs = ComputeExponentialBackoffWithJitter(attempt);
                attempt = Math.Min(attempt + 1, 6);

                try
                {
                    await Task.Delay(delayMs, wakeup.Token).ConfigureAwait(false);
                }
                catch
                {
                    if (token.IsCancellationRequested) break;
                    attempt = 0;
                }
            }
        }

        private async Task RunHeartbeatPingLoopAsync(ClientWebSocket ws, byte[] pingPayload, CancellationToken token)
        {
            while (!token.IsCancellationRequested && ws.State == WebSocketState.Open)
            {
                await Task.Delay(PingInterval, token).ConfigureAwait(false);
                if (token.IsCancellationRequested || ws.State != WebSocketState.Open) break;
                try
                {
                    await SendSpircAsync(ws, pingPayload, WebSocketMessageType.Text, token).ConfigureAwait(false);
                }
                catch
                {
                    try { ws.Abort(); } catch (Exception ex) { Debug.WriteLine("[BackgroundServices] WebSocket abort after failed ping failed: " + ex.Message); }
                    break;
                }
            }
        }
    }
}
