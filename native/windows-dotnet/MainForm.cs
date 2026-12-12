using System;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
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

            _screenShield = new ScreenShieldManager(action =>
            {
                if (IsHandleCreated) RunOnUi(action);
            });
            _screenShield.StatusChanged += PushScreenShieldStatusToWeb;
            _presence = new WindowsPresenceService(this);
            Disposed += (_, _) => { DisposeWindowsInteractions(); _screenShield.Dispose(); _bgServices.Dispose(); };
            InitializeTray(appIcon);
            InitializeDesktopCapsule();
            InitializeWebViewControl();

            Load += async (_, __) => { InitializeWindowsInteractions(); await OnFormLoadedAsync(); };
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
            RegisterSavedHotkeys();
        }

        protected override void OnHandleDestroyed(EventArgs e)
        {
            _hotkeys.Dispose();
            base.OnHandleDestroyed(e);
        }

        protected override void WndProc(ref Message m)
        {
            const int wmHotkey = 0x0312;
            if (m.Msg == wmHotkey && _hotkeys.GetAction(m.WParam.ToInt32(), m.LParam.ToInt64()) is string slot)
            {
                HandleGlobalHotkey(slot);
                return;
            }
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
