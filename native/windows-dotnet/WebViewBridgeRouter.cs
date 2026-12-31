using System;
using System.Diagnostics;
using System.Drawing;
using System.Text.Json;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DayRhythm
{
    internal sealed partial class MainForm
    {
        // Sun = Light, AMOLED = Dark. Page does not use prefers-color-scheme, so page CSS is unaffected.
        internal void ApplyNativeColorScheme()
        {
            try { if (_webView?.CoreWebView2?.Profile is { } p) p.PreferredColorScheme = _activeTheme == "sun" ? CoreWebView2PreferredColorScheme.Light : CoreWebView2PreferredColorScheme.Dark; }
            catch (InvalidOperationException) { }
        }

        private void OnWebMessageReceived(object sender, CoreWebView2WebMessageReceivedEventArgs args)
        {
            if (!IsAppMessageSource(args.Source)) return;
            try
            {
                string json = args.WebMessageAsJson;
                string msg = json.StartsWith("{", StringComparison.Ordinal) ? json : args.TryGetWebMessageAsString();
                if (string.IsNullOrWhiteSpace(msg)) return;
                if (TryRouteWindowCommand(msg)) return;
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
                            if (msgType == "developer-mode" && sender is CoreWebView2 core)
                            {
                                ApplyDeveloperMode(core, doc.RootElement.TryGetProperty("enabled", out var enabled) && enabled.ValueKind == JsonValueKind.True);
                                return;
                            }
                            if (TryRouteWindowCommand(msgType)) return;
                            if (TryRouteScreenShield(msgType, doc.RootElement)) return;
                            if (TryRouteWindowsPref(msgType, doc.RootElement)) return;
                            if (string.Equals(msgType, "capsule-state", StringComparison.OrdinalIgnoreCase))
                            {
                                CapsuleStatePayload payload = JsonSerializer.Deserialize<CapsuleStatePayload>(msg);
                                if (payload != null)
                                {
                                    RunOnUi(() =>
                                    {
                                        _upcomingReminderMs = UpdateQuietWindow.Targets(payload); // gates self-update
                                        if (payload.phoneBatteryPct >= 0 && (!payload.phoneCharging || payload.phoneBatteryPct < payload.phoneChargeLimitPct - 2)
                                            && _activeScreenAlert?.Payload.category == "charge")
                                            _activeScreenAlert?.Close();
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
                                    alertPayload.theme = string.IsNullOrWhiteSpace(alertPayload.theme) ? _activeTheme : NormalizeTheme(alertPayload.theme);
                                    RunOnUi(() => RouteNativeAlert(alertPayload));
                                }
                            }
                            else if (string.Equals(msgType, "theme-sync", StringComparison.OrdinalIgnoreCase))
                            {
                                string nextTheme = doc.RootElement.TryGetProperty("theme", out JsonElement thProp) ? (thProp.GetString() ?? "") : "";
                                RunOnUi(() => SyncFrameTheme(nextTheme));
                            }
                            else if (string.Equals(msgType, "stop-alert", StringComparison.OrdinalIgnoreCase))
                            {
                                // Close only the card the page names; an unnamed request closes nothing.
                                string cardRef = doc.RootElement.TryGetProperty("ref", out JsonElement refProp) ? (refProp.GetString() ?? "") : "";
                                RunOnUi(() => StopNativeAlert(cardRef));
                            }
                            else if (msgType == "dismiss-all-alerts")
                            {
                                RunOnUi(() => StopNativeAlert("", all: true));
                            }
                            else if (string.Equals(msgType, "sync-uid", StringComparison.OrdinalIgnoreCase))
                            {
                                if (!TryReadSpircUid(doc.RootElement, out string uid)) return;
                                if (doc.RootElement.TryGetProperty("idToken", out JsonElement tokenProp) && tokenProp.ValueKind == JsonValueKind.String)
                                    _bgServices.SetSpircFirebaseToken(uid, tokenProp.GetString());
                                if (!string.Equals(_settings.SyncUid, uid, StringComparison.Ordinal))
                                {
                                    _settings.SyncUid = uid;
                                    AppConfig.SaveSettings(_settings);
                                    _bgServices.SetSpircAccount(_settings.RemoteWsUrl, uid);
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
                                    if (_autoLaunchMenuItem != null && _autoLaunchMenuItem.Checked != enabled) _autoLaunchMenuItem.Checked = enabled;
                                    PushWindowsPrefsToWeb();
                                });
                            }
                        }
                    }
                }
            }
            catch (Exception ex) { Program.WriteCrashLog("bridge " + SafeLog.MessageType(args.WebMessageAsJson), ex); }
        }

        private bool TryRouteScreenShield(string type, JsonElement message)
        {
            switch (type)
            {
                case "screenShieldSync":
                    if (message.TryGetProperty("payload", out var payload))
                        _screenShield.Sync(payload.Deserialize<ScreenShieldManager.Schedule>());
                    return true;
                case "snoozeScreenShield":
                case "screenShieldSnooze":
                    if (message.TryGetProperty("minutes", out var minutes) && minutes.ValueKind == JsonValueKind.Number
                        && minutes.TryGetInt32(out int value) && value is >= 1 and <= ScreenShieldManager.MaxSnoozeMinutes)
                        _screenShield.Snooze(value);
                    return true;
                default:
                    return false;
            }
        }
        internal static bool IsAppMessageSource(string source) =>
            Uri.TryCreate(source, UriKind.Absolute, out var uri) && uri.UserInfo.Length == 0 &&
            string.Equals(uri.GetLeftPart(UriPartial.Authority), VirtualAppOrigin, StringComparison.OrdinalIgnoreCase);

        private bool TryRouteWindowCommand(string type)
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

            // The native move loop must start after WebView2's message callback returns.
            if (IsHandleCreated && !Disposing && !IsDisposed)
                BeginInvoke(new Action(() => { if (IsHandleCreated && !Disposing && !IsDisposed) command(); }));
            return true;
        }

        private async void OnNewWindowRequested(object sender, CoreWebView2NewWindowRequestedEventArgs e)
        {
            if (!IsAuthOrAppUrl(e.Uri))
            {
                e.Handled = true;
                OpenExternalUrl(e.Uri);
                return;
            }

            CoreWebView2Deferral deferral = e.GetDeferral();
            Form popupForm = null;
            try
            {
                popupForm = new Form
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
                popupWeb.CoreWebView2.NavigationStarting += (_, args) => args.Cancel = !IsAuthOrAppUrl(args.Uri);
                popupWeb.CoreWebView2.LaunchingExternalUriScheme += (_, args) => args.Cancel = true;
                popupWeb.CoreWebView2.NewWindowRequested += OnNewWindowRequested;
                popupWeb.CoreWebView2.WindowCloseRequested += (_, __) => RunOnUi(() =>
                {
                    if (!popupForm.IsDisposed) popupForm.Close();
                });

                e.NewWindow = popupWeb.CoreWebView2;
                e.Handled = true;
            }
            catch { e.Handled = true; popupForm?.Dispose(); }
            finally { deferral.Complete(); }
        }

        private static bool IsAuthOrAppUrl(string url) =>
            string.Equals(url, "about:blank", StringComparison.OrdinalIgnoreCase) ||
            (Uri.TryCreate(url, UriKind.Absolute, out var uri) && uri.Scheme == Uri.UriSchemeHttps &&
             uri.IsDefaultPort && uri.UserInfo.Length == 0 &&
             uri.Host is VirtualAppHost or "gen-lang-client-0625331922.firebaseapp.com" or "gen-lang-client-0625331922.web.app"
                 or "accounts.google.com" or "accounts.youtube.com" or "consent.google.com"
                 or "myaccount.google.com" or "oauth2.googleapis.com" or "apis.google.com");

        private static void OpenExternalUrl(string url)
        {
            if (!Uri.TryCreate(url, UriKind.Absolute, out var uri) || !uri.IsWellFormedOriginalString() ||
                (uri.Scheme != Uri.UriSchemeHttps && uri.Scheme != Uri.UriSchemeHttp && uri.Scheme != Uri.UriSchemeMailto)) return;
            try { Process.Start(new ProcessStartInfo { FileName = uri.AbsoluteUri, UseShellExecute = true }); }
            catch (Exception ex) { Debug.WriteLine("[MainForm] external link open failed: " + ex.Message); }
        }
    }
}
