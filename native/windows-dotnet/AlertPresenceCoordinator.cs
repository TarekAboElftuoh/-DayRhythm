using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using System.Threading.Tasks;

namespace DayRhythm
{
    internal sealed partial class MainForm
    {
        private const long AlertLifetimeMs = 300_000;
        private readonly List<HeldAlert> _heldAlerts = new();
        private readonly Dictionary<string, long> _handedOff = new(StringComparer.Ordinal);
        private readonly Dictionary<string, PendingHandoff> _handoffs = new(StringComparer.Ordinal);

        [DllImport("kernel32.dll")]
        private static extern bool QueryUnbiasedInterruptTime(out ulong unbiasedTime);

        private static long AwakeMilliseconds =>
            QueryUnbiasedInterruptTime(out ulong ticks) ? (long)(ticks / 10_000) : Environment.TickCount64;

        private sealed record HeldAlert(NativeAlertPayload Payload, long? ExpiresAt);
        private sealed class PendingHandoff
        {
            internal NativeAlertPayload Payload;
            internal bool Canceled;
        }

        private async void RouteNativeAlert(NativeAlertPayload payload)
        {
            if (_isQuitting || Disposing || IsDisposed) return;
            if (_presence.Locked) QueueHeldAlert(payload);
            string key = payload.occurrenceKey;
            if (!string.IsNullOrEmpty(key))
            {
                foreach (var sent in new List<KeyValuePair<string, long>>(_handedOff))
                    if (sent.Value < Environment.TickCount64) _handedOff.Remove(sent.Key);
                if (_handedOff.ContainsKey(key))
                {
                    _heldAlerts.RemoveAll(held => held.Payload.Matches(key));
                    await CloseHandedOffAlertAsync(payload);
                    return;
                }
                if (_handoffs.ContainsKey(key)) return;
                if (_presence.Locked && !payload.IsMedicationAlert)
                {
                    var pending = new PendingHandoff { Payload = payload };
                    _handoffs.Add(key, pending);
                    string uid = _settings.SyncUid;
                    bool sent = await _bgServices.TrySendAlertAsync(uid, payload, handoff: true);
                    _handoffs.Remove(key);
                    if (pending.Canceled || _isQuitting || IsDisposed || uid != _settings.SyncUid)
                    {
                        if (uid != _settings.SyncUid) _heldAlerts.RemoveAll(held => ReferenceEquals(held.Payload, payload));
                        ResumeHeldAlert();
                        return;
                    }
                    if (sent)
                    {
                        _heldAlerts.RemoveAll(held => held.Payload.Matches(key));
                        _handedOff[key] = Environment.TickCount64 + AlertLifetimeMs;
                        await CloseHandedOffAlertAsync(payload);
                        return;
                    }
                }
            }
            ShowOrHoldAlert(payload);
        }

        private async Task CloseHandedOffAlertAsync(NativeAlertPayload payload)
        {
            if (_activeScreenAlert?.Payload.Matches(payload.occurrenceKey) == true) CloseActiveScreenAlert();
            await TryDispatchAppEventAsync("dayrhythm:alert-dismissed", new
            {
                remote = true, payload.occurrenceKey, alertId = payload.id, action = "native_handoff",
            });
        }

        private void QueueHeldAlert(NativeAlertPayload payload)
        {
            if (_heldAlerts.Exists(alert => ReferenceEquals(alert.Payload, payload) || alert.Payload.Matches(payload.CardRef))) return;
            long? expiresAt = _presence.Presenting && !_presence.Locked && !payload.IsSafetyAlert
                ? AwakeMilliseconds + AlertLifetimeMs : null;
            _heldAlerts.Add(new(payload, expiresAt));
        }

        private void ShowOrHoldAlert(NativeAlertPayload payload)
        {
            var active = _activeScreenAlert?.Payload;
            if (active != null && (ReferenceEquals(active, payload) || active.Matches(payload.CardRef))) return;
            QueueHeldAlert(payload);
            ResumeHeldAlert();
        }

        private void ReconcileAlertPresence()
        {
            if (_activeScreenAlert is { } form
                && (_presence.Locked || form.MaskPrivateText != _presence.Presenting))
            {
                QueueHeldAlert(form.Payload);
                CloseActiveScreenAlert();
            }

            if (_presence.Locked)
            {
                long now = AwakeMilliseconds;
                _heldAlerts.RemoveAll(held => held.ExpiresAt < now);
                for (int i = 0; i < _heldAlerts.Count; i++)
                    _heldAlerts[i] = _heldAlerts[i] with { ExpiresAt = null };
                foreach (var held in _heldAlerts.ToArray()) RouteNativeAlert(held.Payload);
            }
            ResumeHeldAlert();
        }

        private void ResumeHeldAlert()
        {
            if (_isQuitting || IsDisposed || _presence.Locked || _activeScreenAlert != null || _webViewEnv == null || _otaTrial != null) return;
            long now = AwakeMilliseconds;
            _heldAlerts.RemoveAll(alert => alert.ExpiresAt < now);
            bool Available(HeldAlert alert) => !_handoffs.ContainsKey(alert.Payload.occurrenceKey ?? "");
            int index = _heldAlerts.FindIndex(alert => alert.Payload.IsMedicationAlert && Available(alert));
            if (index < 0) index = _heldAlerts.FindIndex(alert => alert.Payload.IsSafetyAlert && Available(alert));
            if (index < 0 && !_presence.Presenting) index = _heldAlerts.FindIndex(Available);
            if (index < 0) return;
            var next = _heldAlerts[index];
            _heldAlerts.RemoveAt(index);
            ShowSecondaryMonitorAlert(next.Payload);
        }

        private void StopNativeAlert(string cardRef, bool all = false)
        {
            bool Matches(NativeAlertPayload payload) => all || payload.Matches(cardRef)
                || (cardRef == "charge" && payload.category == "charge");
            _heldAlerts.RemoveAll(alert => Matches(alert.Payload));
            foreach (var pending in _handoffs.Values)
                if (Matches(pending.Payload)) pending.Canceled = true;
            if (_activeScreenAlert is { } form && Matches(form.Payload))
            {
                form.Close();
            }
        }
    }
}
