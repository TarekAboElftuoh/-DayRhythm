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

        // Win32 DWM attributes to unify the Windows title bar color (#070A0F) with the app header
        private const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
        private const int DWMWA_BORDER_COLOR = 34;
        private const int DWMWA_CAPTION_COLOR = 35;
        private const int DWMWA_TEXT_COLOR = 36;

        [DllImport("dwmapi.dll", PreserveSig = true)]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int attrValue, int attrSize);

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
        private bool _wasPhoneCharging;
        private string _capsuleSoundKey = "default";
        private double _desktopVolume = 1;
        private string _wsStatusText = "متصل 24/7 (Firestore لحظي)";
        private ReleaseUpdateInfo _pendingUpdate;
        private long _clockOffsetMs;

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

            HandleCreated += (_, __) => ApplyDarkObsidianTitleBar(Handle);
            Load += async (_, __) => await OnFormLoadedAsync();
            Resize += OnMainFormResize;
            FormClosing += OnMainFormClosing;
        }

        internal static void ApplyDarkObsidianTitleBar(IntPtr hwnd)
        {
            if (hwnd == IntPtr.Zero) return;
            try
            {
                int darkMode = 1;
                DwmSetWindowAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, ref darkMode, sizeof(int));

                // COLORREF format is 0x00BBGGRR -> #070A0F => R=0x07, G=0x0A, B=0x0F => 0x000F0A07
                int captionColor = 0x000F0A07;
                DwmSetWindowAttribute(hwnd, DWMWA_CAPTION_COLOR, ref captionColor, sizeof(int));

                // Subtle title text #F4F4F5 => 0x00F5F4F4
                int textColor = 0x00F5F4F4;
                DwmSetWindowAttribute(hwnd, DWMWA_TEXT_COLOR, ref textColor, sizeof(int));

                // Subtle obsidian border #141B24 => 0x00241B14
                int borderColor = 0x00241B14;
                DwmSetWindowAttribute(hwnd, DWMWA_BORDER_COLOR, ref borderColor, sizeof(int));
            }
            catch
            {
                // Safe no-op on older Windows versions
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
            ApplyDarkObsidianTitleBar(Handle);

            if (_startHidden)
            {
                WindowState = FormWindowState.Minimized;
                ShowInTaskbar = false;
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
            };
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
