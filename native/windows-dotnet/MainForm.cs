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
    internal sealed partial class MainForm : Form
    {
        // Permanent Firebase-authorized domain for gen-lang-client-0625331922
        private const string VirtualAppHost = "gen-lang-client-0625331922.web.app";
        private const string VirtualAppOrigin = "https://gen-lang-client-0625331922.web.app";
        private const string VirtualAppUrl = "https://gen-lang-client-0625331922.web.app/index.html";

        private readonly bool _startHidden;
        private readonly UserSettings _settings;
        private readonly BackgroundServices _bgServices;

        private WebView2 _webView;
        private CoreWebView2Environment _webViewEnv;
        private NotifyIcon _trayIcon;
        private DesktopCapsuleForm _capsuleForm;
        private SecondaryScreenAlertForm _activeScreenAlert;
        private ToolStripMenuItem _wsStatusItem;
        private ToolStripMenuItem _capsuleMenuItem;
        private ToolStripMenuItem _secondaryScreenMenuItem;
        private ToolStripMenuItem _updateMenuItem;
        private ToolStripMenuItem _autoLaunchMenuItem;

        private bool _isQuitting;
        private bool _isDownloadingUpdate;
        private string _capsuleSoundKey = "default";
        private double _desktopVolume = 1;
        private string _wsStatusText = "متصل 24/7 (Firestore لحظي)";
        private ReleaseUpdateInfo _pendingUpdate;
        private long _clockOffsetMs;
        private bool? _lastPublishedMaximized;

        public MainForm(bool startHidden)
        {
            _startHidden = startHidden;
            _settings = AppConfig.LoadSettings();
            AppConfig.ApplyAutoLaunch(_settings.AutoLaunch);

            Text = "إيقاع اليوم | DayRhythm";
            BackColor = Color.FromArgb(7, 10, 15);
            ForeColor = Color.White;
            Width = 1280;
            Height = 860;
            MinimumSize = new Size(420, 700);
            StartPosition = FormStartPosition.CenterScreen;
            FormBorderStyle = FormBorderStyle.Sizable;
            Padding = new Padding(BorderlessWindowHelper.ResizeBorder);

            Icon appIcon = LoadAppIcon();
            if (appIcon != null)
            {
                Icon = appIcon;
            }

            _bgServices = new BackgroundServices(
                onWsStatusChanged: status => RunOnUi(() => UpdateWsStatus(status)),
                onWsMessageReceived: payload => RunOnUi(() => ForwardWsPayloadToWebView(payload)),
                onUpdateAvailable: info => RunOnUi(() => HandleUpdateAvailable(info)),
                onNetworkRecovered: () => RunOnUi(DispatchNetworkRecoveredToWebView)
            );

            InitializeTray(appIcon);
            InitializeDesktopCapsule();
            InitializeWebViewControl();

            Load += async (_, __) => await OnFormLoadedAsync();
            Resize += OnMainFormResize;
            Resize += (_, __) =>
            {
                // Leave a hit-test strip outside the WebView2 child window.
                Padding = WindowState == FormWindowState.Maximized
                    ? Padding.Empty : new Padding(BorderlessWindowHelper.ResizeBorder);
                if (_lastPublishedMaximized != (WindowState == FormWindowState.Maximized))
                    PushWindowStateToWeb();
            };
            FormClosing += OnMainFormClosing;
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            BorderlessWindowHelper.ApplyBorderlessFrame(Handle);
        }

        protected override void WndProc(ref Message m)
        {
            if (!BorderlessWindowHelper.TryHandleMessage(ref m)) base.WndProc(ref m);
        }

        // The bridge queues this command. Hiding preserves the current window state.
        internal void MinimizeWindow() => Hide();

        internal void ToggleMaximizeWindow() => WindowState = WindowState == FormWindowState.Maximized
            ? FormWindowState.Normal : FormWindowState.Maximized;

        internal void CloseWindow() => Close();

        internal void StartWindowDrag() => BorderlessWindowHelper.StartDrag(Handle);

        private void PushWindowStateToWeb()
        {
            if (Disposing || IsDisposed) return;
            try
            {
                if (_webView?.CoreWebView2 is not CoreWebView2 core) return;
                bool maximized = WindowState == FormWindowState.Maximized;
                core.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = "window-maximized-state", maximized }));
                _lastPublishedMaximized = maximized;
            }
            catch (Exception ex) when (ex is InvalidOperationException or COMException)
            {
                Debug.WriteLine("[MainForm] Window state delivery failed: " + ex.Message);
            }
        }

        private static Icon LoadAppIcon()
        {
            try
            {
                string icoPath = Path.Combine(AppContext.BaseDirectory, "app.ico");
                if (File.Exists(icoPath))
                {
                    return new Icon(icoPath);
                }
            }
            catch (Exception ex) { Debug.WriteLine("[MainForm] app icon load failed: " + ex.Message); }
            return SystemIcons.Application;
        }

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

            try
            {
                await BindWebViewAsync();
                _ = RefreshClockOffsetLoopAsync();
                _bgServices.Start(_settings.RemoteWsUrl);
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
                if (args.Uri != null && args.Uri.StartsWith(VirtualAppOrigin, StringComparison.OrdinalIgnoreCase))
                {
                    args.State = CoreWebView2PermissionState.Allow;
                }
            };

            _webView.CoreWebView2.NewWindowRequested += OnNewWindowRequested;
            // Windows' clock drifts (it was ~15 s fast) and only resyncs occasionally, so the PC
            // rang before the phone. Measure real time and let the page fire on it instead.
            _webView.CoreWebView2.NavigationCompleted += (_, __) =>
            {
                PushClockOffsetToWeb();
                PushWindowsPrefsToWeb();
                PushWindowStateToWeb();
            };
            await _webView.CoreWebView2.AddScriptToExecuteOnDocumentCreatedAsync("window.__DAYRHYTHM_BORDERLESS__ = true;");
            _webView.CoreWebView2.Navigate(VirtualAppUrl);
        }

        private void OnWebViewProcessFailed(object sender, CoreWebView2ProcessFailedEventArgs e)
        {
            bool browserExited = e.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited;
            if (!browserExited && e.ProcessFailedKind != CoreWebView2ProcessFailedKind.RenderProcessExited) return;
            if (_isQuitting || Disposing || IsDisposed || !IsHandleCreated) return;
            var failed = _webView;
            BeginInvoke(new Action(async () =>
            {
                if (_isQuitting || IsDisposed || failed != _webView) return;
                try
                {
                    if (!browserExited)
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

        private void RunOnUi(Action action)
        {
            if (IsDisposed) return;
            if (InvokeRequired)
            {
                try { BeginInvoke(action); } catch (Exception ex) { Debug.WriteLine("[MainForm] UI dispatch failed: " + ex.Message); }
            }
            else
            {
                action();
            }
        }
    }
}
