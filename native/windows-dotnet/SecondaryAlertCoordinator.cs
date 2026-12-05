using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DayRhythm
{
    internal sealed partial class MainForm
    {
        private void CloseActiveScreenAlert()
        {
            if (_activeScreenAlert != null && !_activeScreenAlert.IsDisposed)
            {
                _activeScreenAlert.Close();
                _activeScreenAlert.Dispose();
            }
            _activeScreenAlert = null;
        }

        /// <summary>
        /// ONE unified AlertCard (alert.html in WebView2) everywhere on Windows: full-screen on the secondary
        /// monitor when enabled, otherwise a compact card on the primary screen. "Done" hands every item id back to
        /// the web, which completes it and dismisses with the exact occurrenceKey.
        /// </summary>
        private void ShowSecondaryMonitorAlert(NativeAlertPayload payload)
        {
            Screen secondary = SecondaryScreenAlertForm.FindSecondaryScreen();
            bool fullScreen = _settings.AlertsOnSecondaryScreen && secondary != null;
            Screen target = fullScreen ? secondary : (Screen.PrimaryScreen ?? (Screen.AllScreens.Length > 0 ? Screen.AllScreens[0] : null));
            if (_webViewEnv == null || target == null)
            {
                PlayFallbackBeep(payload);
                return;
            }
            try
            {
                CloseActiveScreenAlert();
                int fallbackSnooze = payload != null && payload.snoozeMinutes > 0 ? payload.snoozeMinutes : 5;
                var form = new SecondaryScreenAlertForm(
                    payload,
                    target,
                    onDone: alertPayload =>
                    {
                        string detailJson = JsonSerializer.Serialize(alertPayload);
                        DispatchToWeb($"window.dispatchEvent(new CustomEvent('dayrhythm:alert-done', {{ detail: {detailJson} }}));");
                    },
                    onSnoozed: (alertPayload, minutes, localOnly) =>
                    {
                        string detailJson = JsonSerializer.Serialize(new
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
                        });
                        DispatchToWeb($"window.dispatchEvent(new CustomEvent('dayrhythm:alert-snoozed', {{ detail: {detailJson} }}));");
                    },
                    onDismissed: occurrenceKey =>
                    {
                        // "win_dismiss": nothing was synced natively, so the page records and relays this one.
                        string detailJson = JsonSerializer.Serialize(new
                        {
                            remote = true,
                            occurrenceKey = occurrenceKey ?? "",
                            alertId = payload?.id ?? "",
                            action = "win_dismiss",
                        });
                        DispatchToWeb($"window.dispatchEvent(new CustomEvent('dayrhythm:alert-dismissed', {{ detail: {detailJson} }}));");
                    },
                    compact: !fullScreen
                );
                _activeScreenAlert = form;
                form.FormClosed += (_, __) => { if (_activeScreenAlert == form) _activeScreenAlert = null; };
                form.Show();
                _capsuleForm?.AssertTopMost();
                _ = LoadScreenAlertAsync(form);
            }
            catch
            {
                PlayFallbackBeep(payload);
            }
        }

        private async Task LoadScreenAlertAsync(SecondaryScreenAlertForm form)
        {
            try
            {
                await form.LoadAsync(_webViewEnv, ResolveWwwDirectory());
            }
            catch
            {
                try
                {
                    if (_activeScreenAlert == form) _activeScreenAlert = null;
                    if (!form.IsDisposed) { form.Close(); form.Dispose(); }
                }
                catch
                {
                    // ignore
                }
                PlayFallbackBeep(form.Payload);
            }
        }

        /// <summary>Last resort when the WebView2 card cannot be shown: audible cue only (no GDI card).</summary>
        private void PlayFallbackBeep(NativeAlertPayload payload)
        {
            try
            {
                bool soundOff = payload?.muted == true || _desktopVolume <= 0 || string.Equals(_capsuleSoundKey, "none", StringComparison.OrdinalIgnoreCase);
                if (!soundOff && (_webView?.CoreWebView2?.IsMuted == true || !Visible || WindowState == FormWindowState.Minimized))
                {
                    string sounds = System.IO.Path.Combine(ResolveWwwDirectory(), "sounds");
                    string wav = System.IO.Path.Combine(sounds, $"dr_{FallbackSoundFamily(payload)}.wav");
                    if (!System.IO.File.Exists(wav)) wav = System.IO.Path.Combine(sounds, "dr_general.wav");
                    if (System.IO.File.Exists(wav))
                    {
                        new System.Media.SoundPlayer(wav).Play(); // async; disposing here would cut the clip
                    }
                    else
                    {
                        System.Media.SystemSounds.Asterisk.Play();
                    }
                }
            }
            catch (Exception ex) { Debug.WriteLine("[MainForm] fallback beep failed: " + ex.Message); }
        }

        /// <summary>The alert's own sound family; the category decides when the page sent none.</summary>
        private static string FallbackSoundFamily(NativeAlertPayload payload)
        {
            string family = payload?.soundFamily ?? "";
            // Only plain family names may become a file name.
            if (family.Length > 0 && System.Text.RegularExpressions.Regex.IsMatch(family, "^[a-z_]+$")) return family;
            switch (payload?.category)
            {
                case "prayer":
                case "water":
                case "medication":
                case "pomodoro":
                case "charge":
                    return payload.category;
                case "meeting_event":
                    return "meeting";
                case "walk_health":
                    return "movement";
                case "focus_work":
                    return "focus";
                case "sleep_suhoor":
                    return "sleep";
                default:
                    return "general";
            }
        }
    }
}
