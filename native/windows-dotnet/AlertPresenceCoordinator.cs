using System;
using System.Collections.Generic;
using System.Threading.Tasks;

namespace DayRhythm
{
    internal sealed partial class MainForm
    {
        private const int MaxHeldAlerts = 32;
        private const long AlertLifetimeMs = 300_000;
        private readonly List<HeldAlert> _heldAlerts = new();
        private readonly Dictionary<string, long> _handedOff = new(StringComparer.Ordinal);
        private readonly Dictionary<string, PendingHandoff> _handoffs = new(StringComparer.Ordinal);

        private sealed record HeldAlert(NativeAlertPayload Payload, long ExpiresAt);
        private sealed class PendingHandoff
        {
            internal NativeAlertPayload Payload;
            internal bool Canceled;
        }

        private async void RouteNativeAlert(NativeAlertPayload payload)
        {
            if (_isQuitting || Disposing || IsDisposed) return;
            string key = payload.occurrenceKey;
            if (!string.IsNullOrEmpty(key))
            {
                foreach (var sent in new List<KeyValuePair<string, long>>(_handedOff))
                    if (sent.Value < Environment.TickCount64) _handedOff.Remove(sent.Key);
                if (_handedOff.ContainsKey(key))
                {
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
                    if (_handoffs.GetValueOrDefault(key) == pending) _handoffs.Remove(key);
                    if (pending.Canceled || _isQuitting || IsDisposed || uid != _settings.SyncUid) return;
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

        private void ShowOrHoldAlert(NativeAlertPayload payload)
        {
            if (_presence.Presenting && !payload.IsSafetyAlert)
            {
                _heldAlerts.RemoveAll(alert => alert.ExpiresAt < Environment.TickCount64 || alert.Payload.Matches(payload.CardRef));
                if (_heldAlerts.Count >= MaxHeldAlerts) _heldAlerts.RemoveAt(0);
                _heldAlerts.Add(new(payload, Environment.TickCount64 + AlertLifetimeMs));
                return;
            }
            if (ReferenceEquals(_activeScreenAlert?.Payload, payload)
                && _activeScreenAlert.MaskPrivateText == _presence.Presenting) return;

            ShowSecondaryMonitorAlert(payload);
            SyncAlarmVoiceGuard();
        }

        private void ReconcileAlertPresence()
        {
            if (_activeScreenAlert is { } form)
            {
                var payload = form.Payload;
                if (_presence.Presenting && !payload.IsSafetyAlert)
                {
                    CloseActiveScreenAlert();
                    ShowOrHoldAlert(payload);
                }
                else if (form.MaskPrivateText != _presence.Presenting)
                {
                    CloseActiveScreenAlert();
                    ShowOrHoldAlert(payload);
                }
                if (_presence.Locked) RouteNativeAlert(payload);
            }

            if (_presence.Locked && _heldAlerts.Count > 0)
            {
                // Retain held cards until a handoff succeeds or presentation ends.
                foreach (var held in _heldAlerts.ToArray())
                    if (held.ExpiresAt >= Environment.TickCount64) RouteNativeAlert(held.Payload);
            }
            ResumeHeldAlert();
            SyncAlarmVoiceGuard();
        }

        private void SyncAlarmVoiceGuard()
        {
            var form = _activeScreenAlert;
            bool shouldListen = !_isQuitting && !Disposing && !IsDisposed
                && form != null && !form.IsDisposed
                && !_presence.Locked && !_presence.Presenting
                && form.Payload is { } payload && !payload.muted;
            if (!shouldListen)
            {
                StopAlarmVoiceGuard();
                return;
            }
            GetAlarmVoiceGuard().StartAlertGuard(form.Payload.CardRef, form.Payload.IsMedicationAlert);
        }

        private void StopAlarmVoiceGuard() => _alarmVoiceGuard?.StopAlertGuard();

        private void ResumeHeldAlert()
        {
            if (_isQuitting || IsDisposed || _presence.Presenting || _presence.Locked || _activeScreenAlert != null) return;
            long now = Environment.TickCount64;
            _heldAlerts.RemoveAll(alert => alert.ExpiresAt < now || _handedOff.ContainsKey(alert.Payload.CardRef));
            if (_heldAlerts.Count == 0) return;
            var next = _heldAlerts[0];
            _heldAlerts.RemoveAt(0);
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
                StopAlarmVoiceGuard();
                form.Close();
            }
        }
    }
}
