using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DayRhythm
{
    internal sealed partial class MainForm : Form
    {
        private const string VirtualAppHost = "gen-lang-client-0625331922.web.app";
        private const string VirtualAppOrigin = "https://gen-lang-client-0625331922.web.app";
        private const string VirtualAppUrl = "https://gen-lang-client-0625331922.web.app/index.html";

        private readonly int _uiThreadId = Environment.CurrentManagedThreadId;
        private readonly bool _startHidden;
        private readonly UserSettings _settings;
        private readonly BackgroundServices _bgServices;
        private readonly ScreenShieldManager _screenShield;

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
        private string _wsStatusText = "لم تتصل بعد";
        private ReleaseUpdateInfo _pendingUpdate;
        private long _clockOffsetMs;
        private bool? _lastPublishedMaximized;

        public MainForm(bool startHidden)
        {
            _startHidden = startHidden;
            _settings = AppConfig.LoadSettings();
            AppConfig.ApplyAutoLaunch(_settings.AutoLaunch);

            Text = "إيقاع اليوم | DayRhythm";
            _activeTheme = NormalizeTheme(_settings.FrameTheme);
            ApplyFrameTheme();
            ForeColor = Color.White;
            Width = 1280;
            Height = 860;
            MinimumSize = new Size(420, 700);
            StartPosition = FormStartPosition.CenterScreen;
            FormBorderStyle = FormBorderStyle.Sizable;
            Padding = new Padding(BorderlessWindowHelper.ResizeBorder);

            Icon appIcon = LoadAppIcon();
            if (appIcon != null) Icon = appIcon;

            _bgServices = new BackgroundServices(
                onWsStatusChanged: status => RunOnUi(() => UpdateWsStatus(status)),
                onWsMessageReceived: payload => RunOnUi(() => ForwardWsPayloadToWebView(payload)),
                onUpdateAvailable: info => RunOnUi(() => HandleUpdateAvailable(info)),
                onNetworkRecovered: () => RunOnUi(DispatchNetworkRecoveredToWebView),
                onPhoneReachable: () => RunOnUi(() => { if (_presence.Locked) ReconcileAlertPresence(); })
            );

            _screenShield = new ScreenShieldManager(RunOnUi);
            _screenShield.StatusChanged += PushScreenShieldStatusToWeb;
            _presence = new WindowsPresenceService(this);
            Disposed += (_, _) => { _bgServices.Dispose(); DisposeWindowsInteractions(); _screenShield.Dispose(); };
            InitializeTray(appIcon);
            InitializeDesktopCapsule();
            InitializeWebViewControl();

            Load += async (_, __) => { InitializeWindowsInteractions(); await OnFormLoadedAsync(); };
            VisibleChanged += (_, _) => ApplyWebViewMemoryTarget();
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
            FormClosed += (_, _) => ReleaseOnExit();
        }

        private IntPtr _powerRegistration;
        private const int WmPowerBroadcast = 0x218;
        private const int PbtApmSuspend = 0x04;
        private const int PbtApmResumeAutomatic = 0x12;

        [DllImport("user32.dll", SetLastError = true)]
        private static extern IntPtr RegisterSuspendResumeNotification(IntPtr recipient, uint flags);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool UnregisterSuspendResumeNotification(IntPtr registration);

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            BorderlessWindowHelper.ApplyBorderlessFrame(Handle);
            ApplyFrameTheme();
            _powerRegistration = RegisterSuspendResumeNotification(Handle, flags: 0); // DEVICE_NOTIFY_WINDOW_HANDLE
            SystemEvents.TimeChanged += OnSystemTimeChanged;
            if (_powerRegistration == IntPtr.Zero) SystemEvents.PowerModeChanged += OnFallbackPowerModeChanged;
        }

        protected override void OnHandleDestroyed(EventArgs e)
        {
            SystemEvents.TimeChanged -= OnSystemTimeChanged;
            if (_powerRegistration != IntPtr.Zero) UnregisterSuspendResumeNotification(_powerRegistration);
            else SystemEvents.PowerModeChanged -= OnFallbackPowerModeChanged;
            _powerRegistration = IntPtr.Zero;
            base.OnHandleDestroyed(e);
        }

        private void OnSystemTimeChanged(object sender, EventArgs e) => PostToUi(RefreshClockAndPresence);

        private void OnFallbackPowerModeChanged(object sender, PowerModeChangedEventArgs e)
        {
            if (e.Mode == PowerModes.Resume) PostToUi(OnSystemResume);
            if (e.Mode == PowerModes.Suspend) _bgServices.PauseForSuspend();
        }

        private readonly SemaphoreSlim _clockRefresh = new(0, 1);

        private void RequestClockRefresh()
        {
            if (_clockRefresh.CurrentCount == 0) _clockRefresh.Release();
        }

        private async Task RefreshClockOffsetLoopAsync(CancellationToken token)
        {
            try
            {
                while (!token.IsCancellationRequested)
                {
                    _clockRefresh.Wait(0);
                    long? offset = await Task.Run(NetworkClock.TryGetOffsetMs, token);
                    if (!CanDispatchUi) return;
                    if (offset.HasValue && _clockRefresh.CurrentCount == 0)
                    {
                        _clockOffsetMs = offset.Value;
                        PushClockOffsetToWeb();
                    }
                    await _clockRefresh.WaitAsync(TimeSpan.FromMinutes(offset.HasValue ? 30 : 2), token);
                }
            }
            catch (OperationCanceledException) when (token.IsCancellationRequested) { }
        }

        private void RefreshClockAndPresence()
        {
            _presence.Refresh(recheckSession: true);
            RequestClockRefresh();
        }

        private void OnSystemResume()
        {
            RefreshClockAndPresence();
            _bgServices.TriggerImmediateAutoRecovery();
            _capsuleForm?.RefreshDisplayPlacement();
            _ = TryDispatchAppEventAsync("dayrhythm:system-resume", null);
        }

        internal void ActivateExistingInstance() => PostToUi(ShowAndFocusWindow);

        protected override void WndProc(ref Message m)
        {
            if (m.Msg == WmPowerBroadcast)
            {
                if (m.WParam.ToInt64() == PbtApmSuspend) _bgServices?.PauseForSuspend();
                if (m.WParam.ToInt64() == PbtApmResumeAutomatic) PostToUi(OnSystemResume);
            }
            if (!BorderlessWindowHelper.TryHandleMessage(ref m)) base.WndProc(ref m);
        }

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
                if (File.Exists(icoPath)) return new Icon(icoPath);
            }
            catch (Exception ex) { Debug.WriteLine("[MainForm] app icon load failed: " + ex.Message); }
            return SystemIcons.Application;
        }

        private void RunOnUi(Action action)
        {
            if (!CanDispatchUi) return;
            if (Environment.CurrentManagedThreadId == _uiThreadId) action();
            else PostToUi(action);
        }

        private bool CanDispatchUi => !_isQuitting && IsHandleCreated && !Disposing && !IsDisposed;

        private void PostToUi(Action action)
        {
            if (!CanDispatchUi) return;
            try { BeginInvoke(new Action(() => { if (CanDispatchUi) action(); })); }
            catch (InvalidOperationException) when (!CanDispatchUi) { }
        }
    }
}
