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
        private static string ResolveWwwDirectory()
        {
            BackgroundServices.CleanupOldOtaReleases();
            if (BackgroundServices.HasNewerOtaVersion())
            {
                string otaWww = BackgroundServices.GetOtaWwwDir();
                if (File.Exists(Path.Combine(otaWww, "index.html")))
                {
                    return otaWww;
                }
            }
            string baseWww = Path.Combine(AppContext.BaseDirectory, "www");
            if (File.Exists(Path.Combine(baseWww, "index.html")))
            {
                return baseWww;
            }
            string devDist = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "dist"));
            if (File.Exists(Path.Combine(devDist, "index.html")))
            {
                return devDist;
            }
            return baseWww;
        }

        private void InitializeWebViewControl()
        {
            _webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(7, 10, 15),
                TabStop = false,
            };
            _webView.KeyDown += (_, e) => { if (e.KeyCode == Keys.Tab) { e.Handled = true; e.SuppressKeyPress = true; } };
            Controls.Add(_webView);
        }

        private async Task OnFormLoadedAsync()
        {
            if (_startHidden)
            {
                WindowState = FormWindowState.Minimized;
                Hide();
            }

            _bgServices.Start(_settings.RemoteWsUrl, _settings.SyncUid);
            Activated += (_, _) => _bgServices.RequestAutomaticUpdateCheck();
            try
            {
                await BindWebViewAsync();
                _ = RefreshClockOffsetLoopAsync();
            }
            catch (Exception ex)
            {
                MessageBox.Show(
                    "يلزم تثبيت Microsoft Edge WebView2 Runtime لتشغيل إيقاع اليوم.\n\n" + ex.Message,
                    "إيقاع اليوم | DayRhythm",
                    MessageBoxButtons.OK,
                    MessageBoxIcon.Warning
                );
            }
        }

        private async Task BindWebViewAsync()
        {
            string userDataDir = Path.Combine(AppConfig.GetDataDir(), "WebView2Data");
            // The app lives in the tray most of the time: stop Chromium from throttling timers in a
            // hidden/minimized window, otherwise alerts could fire up to a minute late.
            var envOptions = new CoreWebView2EnvironmentOptions(
                "--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --autoplay-policy=no-user-gesture-required"
            );
            _webViewEnv = await CoreWebView2Environment.CreateAsync(null, userDataDir, envOptions);
            await _webView.EnsureCoreWebView2Async(_webViewEnv);

            ApplyNativeColorScheme();
            _webView.CoreWebView2.Settings.IsStatusBarEnabled = false;
            _webView.CoreWebView2.Settings.AreDefaultContextMenusEnabled = true;

            string wwwDir = ResolveWwwDirectory();
            _webView.CoreWebView2.SetVirtualHostNameToFolderMapping(
                VirtualAppHost,
                wwwDir,
                CoreWebView2HostResourceAccessKind.Allow
            );

            // The desktop capsule renders the app's own capsule page (same theme as the app).
            if (_capsuleForm != null)
            {
                try { await _capsuleForm.AttachWebContentAsync(_webViewEnv, wwwDir); }
                catch { /* capsule is optional */ }
            }

            _webView.CoreWebView2.ProcessFailed += OnWebViewProcessFailed;
            _webView.CoreWebView2.WebMessageReceived += OnWebMessageReceived;

            _webView.CoreWebView2.PermissionRequested += (_, args) =>
            {
                if (args.PermissionKind == CoreWebView2PermissionKind.Microphone)
                    args.State = CoreWebView2PermissionState.Deny;
                else if (IsAppMessageSource(args.Uri))
                    args.State = CoreWebView2PermissionState.Allow;
            };

            _webView.CoreWebView2.NewWindowRequested += OnNewWindowRequested;
            _webView.CoreWebView2.LaunchingExternalUriScheme += (_, args) => args.Cancel = true;
            ulong? appNavigationId = null;
            _webView.CoreWebView2.NavigationStarting += (_, args) =>
            {
                args.Cancel = !IsAuthOrAppUrl(args.Uri);
                if (!args.Cancel) { appNavigationId = args.NavigationId; _appWebReady = false; }
                else if (args.IsUserInitiated && !args.IsRedirected) OpenExternalUrl(args.Uri);
            };
            // Windows' clock drifts (it was ~15 s fast) and only resyncs occasionally, so the PC
            // rang before the phone. Measure real time and let the page fire on it instead.
            _webView.CoreWebView2.NavigationCompleted += (_, args) =>
            {
                if (appNavigationId != args.NavigationId) return;
                _appWebReady = args.IsSuccess && IsAppMessageSource(_webView.CoreWebView2.Source);
                if (!_appWebReady) return;
                PushClockOffsetToWeb();
                PushWindowsPrefsToWeb();
                PushWindowStateToWeb();
                PushScreenShieldStatusToWeb();
                PublishWindowsInteractions();
            };
            await _webView.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync("window.__DAYRHYTHM_BORDERLESS__ = true;window.addEventListener('keydown',function(e){if(!e.isComposing&&e.key==='Tab'){e.preventDefault();e.stopPropagation();}},true);");
            _webView.CoreWebView2.Navigate(VirtualAppUrl);
            ApplyWebViewMemoryTarget();
        }

        private void OnWebViewProcessFailed(object sender, CoreWebView2ProcessFailedEventArgs e)
        {
            bool browserExited = e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited;
            bool hung = e.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessUnresponsive;
            if (!browserExited && !hung && e.ProcessFailedKind != CoreWebView2ProcessFailedKind.RenderProcessExited) return;
            if (hung && !ShouldRecreateHungRenderer()) return;
            _appWebReady = false;
            if (_isQuitting || Disposing || IsDisposed || !IsHandleCreated) return;
            var failed = _webView;
            BeginInvoke(new Action(async () =>
            {
                if (_isQuitting || IsDisposed || failed != _webView) return;
                try
                {
                    if (!browserExited && !hung)
                    {
                        try { failed.CoreWebView2.Reload(); return; }
                        catch (InvalidOperationException) { /* The browser exited during renderer recovery. */ }
                    }
                    _activeScreenAlert?.Close();
                    _capsuleForm?.Dispose();
                    InitializeDesktopCapsule();
                    failed.Dispose();
                    InitializeWebViewControl();
                    await BindWebViewAsync();
                }
                catch (Exception ex) { Debug.WriteLine("[MainForm] WebView recovery failed: " + ex.Message); }
            }));
        }

        private void ForwardWsPayloadToWebView(string payload)
        {
            _ = TryDispatchAppEventAsync("dayrhythm:ws-sync", payload);
        }

        private void DispatchNetworkRecoveredToWebView()
        {
            if (_webView?.CoreWebView2 == null) return;
            _ = _webView.CoreWebView2.ExecuteScriptAsync(
                "window.dispatchEvent(new Event('dayrhythm:network-recovered'));"
            );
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

        private void PushScreenShieldStatusToWeb()
        {
            if (Disposing || IsDisposed) return;
            try
            {
                var core = _webView?.CoreWebView2;
                if (core == null || !IsAppMessageSource(core.Source)) return;
                var status = _screenShield.CurrentStatus;
                core.PostWebMessageAsJson(JsonSerializer.Serialize(new
                {
                    type = "screenShieldStatus",
                    hdrBypassed = status.HdrBypassed,
                    brightnessMethod = status.BrightnessMethod,
                    activeStage = status.ActiveStage,
                }));
            }
            catch (Exception ex) when (ex is InvalidOperationException or COMException)
            {
                Debug.WriteLine("[MainForm] Shield status delivery failed: " + ex.Message);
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
