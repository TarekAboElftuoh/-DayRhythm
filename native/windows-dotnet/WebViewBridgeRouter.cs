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
        private void OnWebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs args)
        {
            try
            {
                string json = args.WebMessageAsJson;
                string msg = json.StartsWith("{", StringComparison.Ordinal) ? json : args.TryGetWebMessageAsString();
                if (string.IsNullOrWhiteSpace(msg)) return;
                if (TryRouteWindowCommand(msg, args.Source)) return;
                if (string.Equals(msg, "check-updates", StringComparison.OrdinalIgnoreCase))
                {
                    RunOnUi(() => _ = RunInteractiveUpdateCheckAsync());
                    return;
                }
                if (string.Equals(msg, "get-win-prefs", StringComparison.OrdinalIgnoreCase))
                {
                    RunOnUi(PushWindowsPrefsToWeb);
                    return;
                }
                if (msg.StartsWith("{", StringComparison.Ordinal))
                {
                    using (JsonDocument doc = JsonDocument.Parse(msg))
                    {
                        if (doc.RootElement.TryGetProperty("type", out JsonElement typeEl))
                        {
                            string msgType = typeEl.GetString() ?? "";
                            if (TryRouteWindowCommand(msgType, args.Source)) return;
                            if (string.Equals(msgType, "capsule-state", StringComparison.OrdinalIgnoreCase))
                            {
                                CapsuleStatePayload payload = JsonSerializer.Deserialize<CapsuleStatePayload>(msg);
                                if (payload != null)
                                {
                                    RunOnUi(() =>
                                    {
                                        if (payload.phoneBatteryPct >= 0 && (!payload.phoneCharging || payload.phoneBatteryPct < payload.phoneChargeLimitPct - 2)
                                            && _activeScreenAlert?.Payload.category == "charge")
                                            _activeScreenAlert?.Close();
                                        _capsuleSoundKey = payload.soundKey ?? "default";
                                        _desktopVolume = payload.desktopVolume;
                                        _capsuleForm?.UpdateState(payload);
                                    });
                                }
                            }
                            else if (string.Equals(msgType, "show-native-capsule", StringComparison.OrdinalIgnoreCase))
                            {
                                RunOnUi(() =>
                                {
                                    _settings.ShowDesktopCapsule = true;
                                    AppConfig.SaveSettings(_settings);
                                    if (_capsuleMenuItem != null) _capsuleMenuItem.Checked = true;
                                    _capsuleForm?.ShowFloating();
                                });
                            }
                            else if (string.Equals(msgType, "native-alert", StringComparison.OrdinalIgnoreCase))
                            {
                                NativeAlertPayload alertPayload = JsonSerializer.Deserialize<NativeAlertPayload>(msg);
                                if (alertPayload != null)
                                {
                                    RunOnUi(() => ShowSecondaryMonitorAlert(alertPayload));
                                }
                            }
                            else if (string.Equals(msgType, "stop-alert", StringComparison.OrdinalIgnoreCase))
                            {
                                // Close only the card the page names; an unnamed request closes nothing.
                                string cardRef = doc.RootElement.TryGetProperty("ref", out JsonElement refProp) ? (refProp.GetString() ?? "") : "";
                                RunOnUi(() =>
                                {
                                    var card = _activeScreenAlert?.Payload;
                                    if (card?.Matches(cardRef) == true || (cardRef == "charge" && card?.category == "charge"))
                                        _activeScreenAlert?.Close();
                                });
                            }
                            else if (msgType == "dismiss-all-alerts")
                            {
                                RunOnUi(() => _activeScreenAlert?.Close());
                            }
                            else if (string.Equals(msgType, "sync-uid", StringComparison.OrdinalIgnoreCase))
                            {
                                string uid = doc.RootElement.TryGetProperty("uid", out JsonElement uidProp) ? (uidProp.GetString() ?? "") : "";
                                if (!string.Equals(_settings.SyncUid, uid, StringComparison.Ordinal))
                                {
                                    _settings.SyncUid = uid;
                                    AppConfig.SaveSettings(_settings);
                                }
                            }
                            else if (string.Equals(msgType, "set-auto-launch", StringComparison.OrdinalIgnoreCase))
                            {
                                bool enabled = doc.RootElement.TryGetProperty("enabled", out JsonElement enProp)
                                    && enProp.ValueKind == JsonValueKind.True;
                                RunOnUi(() =>
                                {
                                    _settings.AutoLaunch = enabled;
                                    AppConfig.SaveSettings(_settings);
                                    AppConfig.ApplyAutoLaunch(enabled);
                                    if (_autoLaunchMenuItem != null && _autoLaunchMenuItem.Checked != enabled)
                                    {
                                        _autoLaunchMenuItem.Checked = enabled;
                                    }
                                    PushWindowsPrefsToWeb();
                                });
                            }
                        }
                    }
                }
            }
            catch (Exception ex) { Debug.WriteLine("[MainForm] web message handling failed: " + ex.Message); }
        }

        private bool TryRouteWindowCommand(string type, string source)
        {
            Action command = type switch
            {
                "window-minimize" => MinimizeWindow,
                "window-toggle-maximize" => ToggleMaximizeWindow,
                "window-close" => CloseWindow,
                "window-start-drag" => StartWindowDrag,
                "get-window-state" => PushWindowStateToWeb,
                _ => null,
            };
            if (command == null) return false;
            if (!Uri.TryCreate(source, UriKind.Absolute, out var uri)
                || !string.Equals(uri.GetLeftPart(UriPartial.Authority), VirtualAppOrigin, StringComparison.OrdinalIgnoreCase))
                return true;

            // The native move loop must start after WebView2's message callback returns.
            if (IsHandleCreated && !Disposing && !IsDisposed)
            {
                BeginInvoke(new Action(() =>
                {
                    if (IsHandleCreated && !Disposing && !IsDisposed) command();
                }));
            }
            return true;
        }

        private async void OnNewWindowRequested(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            string uri = e.Uri ?? "";
            if (!IsAuthOrAppUrl(uri))
            {
                e.Handled = true;
                try { Process.Start(new ProcessStartInfo { FileName = uri, UseShellExecute = true }); } catch (Exception ex) { Debug.WriteLine("[MainForm] external link open failed: " + ex.Message); }
                return;
            }

            CoreWebView2Deferral deferral = e.GetDeferral();
            try
            {
                Form popupForm = new Form
                {
                    Text = "تسجيل الدخول — إيقاع اليوم",
                    Width = 520,
                    Height = 680,
                    BackColor = Color.FromArgb(7, 10, 15),
                    StartPosition = FormStartPosition.CenterParent,
                    Icon = Icon,
                };
                popupForm.HandleCreated += (_, __) => BorderlessWindowHelper.ApplyDarkObsidianTitleBar(popupForm.Handle);

                WebView2 popupWeb = new WebView2
                {
                    Dock = DockStyle.Fill,
                    DefaultBackgroundColor = Color.FromArgb(7, 10, 15),
                };
                popupForm.Controls.Add(popupWeb);
                popupForm.Show(this);

                await popupWeb.EnsureCoreWebView2Async(_webViewEnv);
                popupWeb.CoreWebView2.WindowCloseRequested += (_, __) => RunOnUi(() =>
                {
                    if (!popupForm.IsDisposed) popupForm.Close();
                });

                e.NewWindow = popupWeb.CoreWebView2;
                e.Handled = true;
            }
            catch
            {
                e.Handled = false;
            }
            finally
            {
                deferral.Complete();
            }
        }

        private static bool IsAuthOrAppUrl(string rawUrl)
        {
            if (string.IsNullOrWhiteSpace(rawUrl) || string.Equals(rawUrl, "about:blank", StringComparison.OrdinalIgnoreCase))
                return true;
            if (!Uri.TryCreate(rawUrl, UriKind.Absolute, out Uri uri)) return false;
            string host = uri.Host.ToLowerInvariant();
            return host == VirtualAppHost
                || host == "localhost"
                || host == "127.0.0.1"
                || host == "accounts.google.com"
                || host.EndsWith(".google.com")
                || host.EndsWith(".googleapis.com")
                || host.EndsWith(".firebaseapp.com")
                || host.EndsWith(".web.app")
                || host.EndsWith(".gstatic.com");
        }

        private void ForwardWsPayloadToWebView(string payload)
        {
            if (_webView?.CoreWebView2 == null) return;
            string jsonLiteral = JsonSerializer.Serialize(payload);
            string script = $"window.dispatchEvent(new CustomEvent('dayrhythm:ws-sync', {{ detail: {jsonLiteral} }}));";
            _ = _webView.CoreWebView2.ExecuteScriptAsync(script);
        }

        private void DispatchNetworkRecoveredToWebView()
        {
            if (_webView?.CoreWebView2 == null) return;
            _ = _webView.CoreWebView2.ExecuteScriptAsync(
                "window.dispatchEvent(new Event('dayrhythm:network-recovered'));"
            );
        }

        private void PushWindowsPrefsToWeb()
        {
            string val = _settings.AutoLaunch ? "true" : "false";
            string capsule = _settings.ShowDesktopCapsule ? "true" : "false";
            DispatchToWeb($"window.__drWinAutoLaunch={val};window.dispatchEvent(new CustomEvent('dayrhythm:win-prefs',{{detail:{{autoLaunch:{val},capsuleVisible:{capsule}}}}}));");
        }

        private void PushClockOffsetToWeb()
        {
            long off = _clockOffsetMs;
            DispatchToWeb($"window.__drClockOffsetMs={off};window.dispatchEvent(new CustomEvent('dayrhythm:clock-offset',{{detail:{off}}}));");
        }

        private async System.Threading.Tasks.Task RefreshClockOffsetLoopAsync()
        {
            while (!_isQuitting)
            {
                long? off = await System.Threading.Tasks.Task.Run(NetworkClock.TryGetOffsetMs);
                if (off.HasValue)
                {
                    _clockOffsetMs = off.Value;
                    PushClockOffsetToWeb();
                }
                await System.Threading.Tasks.Task.Delay(off.HasValue ? TimeSpan.FromMinutes(30) : TimeSpan.FromMinutes(2));
            }
        }

        private void DispatchToWeb(string script)
        {
            RunOnUi(() =>
            {
                if (_webView?.CoreWebView2 != null) _ = _webView.CoreWebView2.ExecuteScriptAsync(script);
            });
        }
    }
}
