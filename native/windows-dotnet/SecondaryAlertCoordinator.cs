using System;
using System.Diagnostics;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows.Forms;
using DayRhythm.Ai;

namespace DayRhythm
{
    internal sealed partial class MainForm
    {
        private void CloseActiveScreenAlert()
        {
            StopAlarmVoiceGuard();
            var form = _activeScreenAlert;
            _activeScreenAlert = null;
            if (form == null || form.IsDisposed) return;

            try
            {
                form.Close();
            }
            catch (Exception ex)
            {
                Debug.WriteLine("[MainForm] alert close failed: " + ex.Message);
            }

            try
            {
                if (!form.IsDisposed) form.Dispose();
            }
            catch (Exception ex)
            {
                Debug.WriteLine("[MainForm] alert disposal failed: " + ex.Message);
            }
        }

        /// <summary>
        /// ONE unified AlertCard (alert.html in WebView2) everywhere on Windows: full-screen on the secondary
        /// monitor when enabled, otherwise a compact card on the primary screen. "Done" hands every item id back to
        /// the web, which completes it and dismisses with the exact occurrenceKey.
        /// </summary>
        private void ShowSecondaryMonitorAlert(NativeAlertPayload payload)
        {
            if (_isQuitting) return;

            Screen secondary = SecondaryScreenAlertForm.FindSecondaryScreen();
            bool fullScreen = !_presence.Presenting && _settings.AlertsOnSecondaryScreen && secondary != null;
            Screen target = fullScreen ? secondary : (Screen.PrimaryScreen ?? (Screen.AllScreens.Length > 0 ? Screen.AllScreens[0] : null));
            if (_webViewEnv == null || target == null)
            {
                CloseUnavailableAlert(payload);
                return;
            }

            CloseActiveScreenAlert();
            if (_isQuitting || _activeScreenAlert != null) return;

            SecondaryScreenAlertForm form = null;
            try
            {
                if (payload != null && string.IsNullOrWhiteSpace(payload.theme)) payload.theme = _activeTheme;
                int fallbackSnooze = payload != null && payload.snoozeMinutes > 0 ? payload.snoozeMinutes : 5;
                form = new SecondaryScreenAlertForm(
                    payload,
                    target,
                    onDone: async alertPayload => await DispatchAlertDoneAsync(alertPayload),
                    onSnoozed: async (alertPayload, minutes, localOnly) =>
                        await DispatchAlertSnoozedAsync(alertPayload, minutes, fallbackSnooze, localOnly),
                    onDismissed: async occurrenceKey => await DispatchAlertDismissedAsync(payload, occurrenceKey),
                    compact: !fullScreen
                ) { MaskPrivateText = _presence.Presenting };
                _activeScreenAlert = form;
                form.FormClosed += (_, __) =>
                {
                    if (_activeScreenAlert == form)
                    {
                        _activeScreenAlert = null;
                        StopAlarmVoiceGuard();
                    }
                    if (!_isQuitting && IsHandleCreated) BeginInvoke(new Action(ResumeHeldAlert));
                };
                form.Show();
                SyncAlarmVoiceGuard();
                _capsuleForm?.AssertTopMost();
                _ = LoadScreenAlertAsync(form);
            }
            catch
            {
                HandleScreenAlertFailure(form, payload);
            }
        }

        private async Task DispatchAlertDoneAsync(NativeAlertPayload alertPayload)
        {
            if (!await TryDispatchAppEventAsync("dayrhythm:alert-done", alertPayload))
                await SendNativeDismissalAsync(alertPayload);
        }

        private async Task DispatchAlertSnoozedAsync(NativeAlertPayload alertPayload, int minutes, int fallbackSnooze, bool localOnly)
        {
            var detail = new
            {
                id = alertPayload?.id ?? "",
                occurrenceKey = alertPayload?.occurrenceKey ?? "",
                emoji = alertPayload?.emoji ?? "🔔",
                title = alertPayload?.title ?? "",
                description = alertPayload?.description ?? "",
                sourceLabel = alertPayload?.sourceLabel ?? "تنبيه مؤجّل",
                category = alertPayload?.category ?? "general",
                isHydration = alertPayload?.isHydration ?? false,
                medicationId = alertPayload?.medicationId ?? "",
                medicationDoseTime24 = alertPayload?.medicationDoseTime24 ?? "",
                habitId = alertPayload?.habitId ?? "",
                dayTaskId = alertPayload?.dayTaskId ?? "",
                taskId = alertPayload?.taskId ?? "",
                taskListId = alertPayload?.taskListId ?? "",
                blockId = alertPayload?.blockId ?? "",
                soundFamily = alertPayload?.soundFamily ?? "",
                minutes = minutes > 0 ? minutes : fallbackSnooze,
                localOnly = localOnly,
            };
            if (!await TryDispatchAppEventAsync("dayrhythm:alert-snoozed", detail) && !localOnly)
                await SendNativeDismissalAsync(alertPayload);
        }

        private async Task DispatchAlertDismissedAsync(NativeAlertPayload payload, string occurrenceKey)
        {
            var detail = new
            {
                remote = true,
                occurrenceKey = occurrenceKey ?? "",
                alertId = payload?.id ?? "",
                action = "win_dismiss",
            };
            if (!await TryDispatchAppEventAsync("dayrhythm:alert-dismissed", detail))
                await SendNativeDismissalAsync(payload);
        }

        private void HandleVoiceAlertCommand(string occurrenceKey, AlarmVoiceCommand command)
        {
            RunOnUi(async () =>
            {
                if (_isQuitting || Disposing || IsDisposed) return;
                var form = _activeScreenAlert;
                if (form == null || form.IsDisposed || !form.Payload.Matches(occurrenceKey)) return;
                var payload = form.Payload;
                int fallbackSnooze = payload.snoozeMinutes > 0 ? payload.snoozeMinutes : 5;
                CloseActiveScreenAlert();
                if (command == AlarmVoiceCommand.Done && !payload.IsMedicationAlert)
                    await DispatchAlertDoneAsync(payload);
                else if (command == AlarmVoiceCommand.Snooze)
                    await DispatchAlertSnoozedAsync(payload, fallbackSnooze, fallbackSnooze, localOnly: false);
                else if (command == AlarmVoiceCommand.Dismiss)
                    await DispatchAlertDismissedAsync(payload, payload.occurrenceKey);
            });
        }

        private async Task SendNativeDismissalAsync(NativeAlertPayload payload)
        {
            // A keyless native card must never become an account-wide remote dismissal.
            if (payload == null || string.IsNullOrWhiteSpace(payload.occurrenceKey)) return;
            await _bgServices.TrySendAlertAsync(_settings.SyncUid, payload, handoff: false);
        }

        private async Task LoadScreenAlertAsync(SecondaryScreenAlertForm form)
        {
            try
            {
                await form.LoadAsync(_webViewEnv, ResolveWwwDirectory());
            }
            catch
            {
                HandleScreenAlertFailure(form, form.Payload);
            }
        }

        private void HandleScreenAlertFailure(SecondaryScreenAlertForm form, NativeAlertPayload payload)
        {
            if (_activeScreenAlert != form) return;

            CloseActiveScreenAlert();
            if (!_isQuitting && _activeScreenAlert == null) CloseUnavailableAlert(payload);
        }

        private void CloseUnavailableAlert(NativeAlertPayload payload)
        {
            string detail = JsonSerializer.Serialize(new
            {
                remote = true,
                occurrenceKey = payload?.occurrenceKey ?? "",
                alertId = payload?.id ?? "",
                action = "native_unavailable",
            });
            DispatchToWeb($"window.dispatchEvent(new CustomEvent('dayrhythm:alert-dismissed', {{ detail: {detail} }}));");
        }
    }
}
