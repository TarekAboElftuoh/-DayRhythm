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
        private static string ResolveConfirmedWwwDirectory()
        {
            if (BackgroundServices.GetConfirmedOta() is { } release) return release.DirectoryPath;
            string baseWww = Path.Combine(AppContext.BaseDirectory, "www");
            if (File.Exists(Path.Combine(baseWww, "index.html"))) return baseWww;
            string devDist = Path.GetFullPath(Path.Combine(AppContext.BaseDirectory, "..", "..", "..", "..", "dist"));
            return File.Exists(Path.Combine(devDist, "index.html")) ? devDist : baseWww;
        }

        private void InitializeWebViewControl()
        {
            _webView = new WebView2
            {
                Dock = DockStyle.Fill,
                DefaultBackgroundColor = Color.FromArgb(7, 10, 15),
                TabStop = false,
            };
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
            _ = RefreshClockOffsetLoopAsync(_bgServices.ShutdownToken);
            await RecoverWebViewAsync(reset: false);
        }

        private void ApplyDeveloperMode(CoreWebView2 core, bool enabled)
        {
            if (core != _webView?.CoreWebView2 || !IsAppMessageSource(core.Source) || core.Settings.AreDevToolsEnabled == enabled) return;
            _webView.TabStop = enabled;
            core.Settings.AreDevToolsEnabled = core.Settings.AreDefaultContextMenusEnabled = enabled;
            // WebView2 applies these settings on the next top-level navigation.
            core.Reload();
        }

        private async Task BindWebViewAsync()
        {
            string userDataDir = Path.Combine(AppConfig.GetDataDir(), "WebView2Data");
            // The app lives in the tray most of the time: stop Chromium from throttling timers in a
            // hidden/minimized window, otherwise alerts could fire up to a minute late.
            var envOptions = new CoreWebView2EnvironmentOptions(
                "--disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --autoplay-policy=no-user-gesture-required"
            );
            var view = _webView;
            var env = await CoreWebView2Environment.CreateAsync(null, userDataDir, envOptions);
            if (!CanDispatchUi || view != _webView) return;
            await view.EnsureCoreWebView2Async(env);
            if (!CanDispatchUi || view != _webView) return;

            ApplyNativeColorScheme();
            _webView.CoreWebView2.Settings.IsStatusBarEnabled = false;
            view.CoreWebView2.Settings.AreDevToolsEnabled = view.CoreWebView2.Settings.AreDefaultContextMenusEnabled = false;
            var trial = BackgroundServices.BeginOtaBoot();
            string wwwDir = trial?.DirectoryPath ?? ResolveConfirmedWwwDirectory();
            view.CoreWebView2.SetVirtualHostNameToFolderMapping(VirtualAppHost, wwwDir, CoreWebView2HostResourceAccessKind.Allow);
            if (_capsuleForm != null)
            {
                try { await _capsuleForm.AttachWebContentAsync(env, wwwDir, OnWebViewProcessFailed); }
                catch { /* capsule is optional */ }
            }
            if (!CanDispatchUi || view != _webView) return;
            _webView.CoreWebView2.ProcessFailed += OnWebViewProcessFailed;
            _webView.CoreWebView2.WebMessageReceived += OnWebMessageReceived;
            _webView.CoreWebView2.PermissionRequested += (_, args) =>
            {
                if (args.PermissionKind == CoreWebView2PermissionKind.Microphone)
                    args.State = IsAppMessageSource(args.Uri)
                        ? CoreWebView2PermissionState.Allow
                        : CoreWebView2PermissionState.Deny;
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
            _webView.CoreWebView2.NavigationCompleted += (sender, args) =>
            {
                if (!CanDispatchUi || view != _webView || appNavigationId != args.NavigationId) return;
                _appWebReady = args.IsSuccess && IsAppMessageSource(((CoreWebView2)sender).Source);
                if (!_appWebReady)
                {
                    if (trial != null && !args.IsSuccess) PostToUi(() => FailOtaBoot(trial));
                    return;
                }
                PushClockOffsetToWeb();
                PushWindowsPrefsToWeb();
                PushWindowStateToWeb();
                PushScreenShieldStatusToWeb();
                PublishWindowsInteractions();
            };
            await _webView.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync(
                "window.__DAYRHYTHM_BORDERLESS__=true;window.addEventListener('keydown',e=>{" +
                "if(e.key!=='Tab'&&e.key!=='F12')return;try{if(localStorage.getItem('dayrhythm_developer_mode')==='true')return;}catch{}" +
                "e.preventDefault();e.stopPropagation();},true);");
            if (!CanDispatchUi || view != _webView) return;
            _webViewEnv = env;
            if (trial == null) view.CoreWebView2.Navigate(VirtualAppUrl);
            else StartOtaTrial(view.CoreWebView2, trial);
            ResumeHeldAlert();
            ApplyWebViewMemoryTarget();
        }

        private bool _webViewRecovering;
        private long _nextRecoveryAt;

        private void OnWebViewProcessFailed(object sender, CoreWebView2ProcessFailedEventArgs e)
        {
            var kind = e.ProcessFailedKind;
            if (kind == CoreWebView2ProcessFailedKind.RenderProcessUnresponsive && !ShouldRecreateHungRenderer()) return;
            if (kind is not (CoreWebView2ProcessFailedKind.BrowserProcessExited or CoreWebView2ProcessFailedKind.RenderProcessExited or CoreWebView2ProcessFailedKind.RenderProcessUnresponsive)) return;
            PostToUi(() =>
            {
                if (_otaTrial != null) FailOtaBoot(_otaTrial);
                else _ = RecoverWebViewAsync(reset: true);
            });
        }

        private async Task RecoverWebViewAsync(bool reset)
        {
            if (_webViewRecovering || !CanDispatchUi) return;
            var capsuleState = _capsuleForm is { IsDisposed: false } ? _capsuleForm.GetLastPayload() : null;
            _webViewRecovering = true;
            try
            {
                for (int attempt = 0; CanDispatchUi; attempt = Math.Min(attempt + 1, 6))
                {
                    try
                    {
                        if (reset)
                        {
                            _appWebReady = false;
                            _webViewEnv = null;
                            if (_activeScreenAlert is { } alert) QueueHeldAlert(alert.Payload);
                            CloseActiveScreenAlert();
                            _capsuleForm?.Dispose();
                            _webView.Dispose();
                            long delay = Math.Max(250L << attempt, _nextRecoveryAt - Environment.TickCount64);
                            await Task.Delay((int)delay, _bgServices.ShutdownToken);
                            if (!CanDispatchUi) return;
                            InitializeDesktopCapsule();
                            _capsuleForm.UpdateState(capsuleState);
                            InitializeWebViewControl();
                        }
                        _nextRecoveryAt = Environment.TickCount64 + 5_000;
                        await BindWebViewAsync();
                        return;
                    }
                    catch (Exception ex)
                    {
                        if (!CanDispatchUi) return;
                        _otaTrial = null;
                        Debug.WriteLine("[MainForm] WebView recovery failed: " + ex.Message);
                        reset = true;
                    }
                }
            }
            finally
            {
                _webViewRecovering = false;
                if (_otaReloadRequested) PostToUi(ReloadStagedOta);
            }
        }

        private void ForwardWsPayloadToWebView(string payload)
        {
            _ = TryDispatchAppEventAsync("dayrhythm:ws-sync", payload);
        }

        private void DispatchNetworkRecoveredToWebView()
        {
            RequestClockRefresh();
            _ = TryDispatchAppEventAsync("dayrhythm:network-recovered", null);
        }

        private void PushClockOffsetToWeb()
        {
            long off = _clockOffsetMs;
            DispatchToWeb($"window.__drClockOffsetMs={off};window.dispatchEvent(new CustomEvent('dayrhythm:clock-offset',{{detail:{off}}}));");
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
