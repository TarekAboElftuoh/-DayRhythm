using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DayRhythm
{
    /// <summary>
    /// Floating desktop capsule. Its content is the app's own capsule page (capsule.html) rendered by
    /// WebView2 with the same Tailwind theme, fonts and colours as DayRhythm — replacing the old
    /// hand-drawn GDI+ pill that never matched the app. The form keeps the native parts: right-click
    /// menu, drag, saved position, monitor snapping. The page reports its exact size and corner radius.
    /// </summary>
    internal sealed partial class DesktopCapsuleForm : Form
    {
        private const string CapsuleHost = "gen-lang-client-0625331922.web.app";
        private const string CapsuleUrl = "https://gen-lang-client-0625331922.web.app/capsule.html";
        private const int WM_NCLBUTTONDOWN = 0xA1;
        private const int HTCAPTION = 0x2;

        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

        private readonly UserSettings _settings;
        private readonly Action _onOpenMainWindow;
        private readonly Action<bool> _onVisibilityChanged;
        private readonly Action _onQuickWater;
        private readonly Action _onQuickMedication;
        private readonly Action<string, string> _onPrefsChangedByUser;

        private WebView2 _web;
        private bool _webReady;
        private CapsuleStatePayload _lastPayload = new CapsuleStatePayload();
        private bool _isVertical;
        private string _sizeMode = "md";

        public DesktopCapsuleForm(
            UserSettings settings,
            Action onOpenMainWindow,
            Action<bool> onVisibilityChanged,
            Action onQuickWater = null,
            Action onQuickMedication = null,
            Action<string, string> onPrefsChangedByUser = null)
        {
            _settings = settings;
            _onOpenMainWindow = onOpenMainWindow;
            _onVisibilityChanged = onVisibilityChanged;
            _onQuickWater = onQuickWater;
            _onQuickMedication = onQuickMedication;
            _onPrefsChangedByUser = onPrefsChangedByUser;

            _isVertical = string.Equals(_settings.CapsuleOrientation, "vertical", StringComparison.OrdinalIgnoreCase);
            _sizeMode = NormalizeSize(_settings.CapsuleSize);

            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            TopMost = true;
            ShowInTaskbar = false;
            // Same surface colour as the app's cards, so nothing flashes while the page loads.
            BackColor = Color.FromArgb(11, 14, 20);
            Size = new Size(150, 44);

            BuildContextMenu();
            InitSavePositionTimer();
            InitMenuDismissTimer();
            InitTopMostTimer();

            RestoreSavedPosition();
        }

        protected override bool ShowWithoutActivation => true;

        protected override CreateParams CreateParams
        {
            get
            {
                CreateParams cp = base.CreateParams;
                cp.ExStyle |= LayeredWindowHelper.WS_EX_TOOLWINDOW
                            | LayeredWindowHelper.WS_EX_TOPMOST
                            | LayeredWindowHelper.WS_EX_NOACTIVATE;
                return cp;
            }
        }

        /// <summary>
        /// Loads capsule.html from the same web bundle (and WebView2 profile) as the main window.
        /// Called by MainForm once its WebView2 environment exists, and again after an OTA update.
        /// </summary>
        public async Task AttachWebContentAsync(CoreWebView2Environment env, string wwwDir)
        {
            if (IsDisposed) return;
            if (_web == null)
            {
                _web = new WebView2
                {
                    Dock = DockStyle.Fill,
                    DefaultBackgroundColor = BackColor,
                };
                Controls.Add(_web);
                await _web.EnsureCoreWebView2Async(env);
                CoreWebView2Settings s = _web.CoreWebView2.Settings;
                s.AreDefaultContextMenusEnabled = false;
                s.AreDevToolsEnabled = false;
                s.IsStatusBarEnabled = false;
                s.IsZoomControlEnabled = false;
                s.AreBrowserAcceleratorKeysEnabled = false;
                _web.CoreWebView2.WebMessageReceived += OnWebMessage;
                _web.CoreWebView2.NavigationCompleted += (_, __) =>
                {
                    _webReady = true;
                    PushStateToWeb();
                };
            }
            _webReady = false;
            _web.CoreWebView2.SetVirtualHostNameToFolderMapping(
                CapsuleHost,
                wwwDir,
                CoreWebView2HostResourceAccessKind.Allow
            );
            _web.CoreWebView2.Navigate(CapsuleUrl);
        }

        private void OnWebMessage(object sender, CoreWebView2WebMessageReceivedEventArgs args)
        {
            try
            {
                string raw = args.TryGetWebMessageAsString();
                if (string.IsNullOrWhiteSpace(raw)) return;
                using JsonDocument doc = JsonDocument.Parse(raw);
                HandleWebMessage(doc.RootElement);
            }
            catch
            {
                // ignore malformed messages
            }
        }

        private void HandleWebMessage(JsonElement msg)
        {
            string type = msg.TryGetProperty("type", out JsonElement t) ? t.GetString() : "";
            switch (type)
            {
                case "capsule-size":
                {
                    double w = msg.GetProperty("w").GetDouble();
                    double h = msg.GetProperty("h").GetDouble();
                    double r = msg.TryGetProperty("radius", out JsonElement rr) ? rr.GetDouble() : h / 2;
                    ApplyContentSize(w, h, r);
                    break;
                }
                case "alarm_dismiss":
                    DismissTemporarily();
                    break;
                case "capsule-drag":
                    ReleaseCapture();
                    SendMessage(Handle, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero);
                    break;
                case "capsule-menu":
                    SyncMenuCheckmarks();
                    _contextMenu.Show(Cursor.Position);
                    _menuDismissTimer.Start();
                    break;
                case "capsule-open":
                    _onOpenMainWindow?.Invoke();
                    break;
            }
        }

        private void PushStateToWeb()
        {
            if (!_webReady || _web?.CoreWebView2 == null) return;
            _lastPayload.orientation = _isVertical ? "vertical" : "horizontal";
            _lastPayload.size = _sizeMode;
            try
            {
                string json = JsonSerializer.Serialize(new { type = "capsule-state", state = _lastPayload });
                _web.CoreWebView2.PostWebMessageAsJson(json);
            }
            catch
            {
                // WebView2 not ready yet
            }
        }

        public CapsuleStatePayload GetLastPayload() => _lastPayload;

        public void UpdateState(CapsuleStatePayload payload)
        {
            if (payload == null) return;
            _lastPayload = payload;
            if (!string.IsNullOrWhiteSpace(payload.orientation))
            {
                bool nextVert = string.Equals(payload.orientation, "vertical", StringComparison.OrdinalIgnoreCase);
                if (nextVert != _isVertical)
                {
                    _isVertical = nextVert;
                    _settings.CapsuleOrientation = nextVert ? "vertical" : "horizontal";
                    AppConfig.SaveSettings(_settings);
                }
            }
            if (!string.IsNullOrWhiteSpace(payload.size))
            {
                string nextSize = NormalizeSize(payload.size);
                if (nextSize != _sizeMode)
                {
                    _sizeMode = nextSize;
                    _settings.CapsuleSize = nextSize;
                    AppConfig.SaveSettings(_settings);
                }
            }
            SyncMenuCheckmarks();
            PushStateToWeb();
        }

        public void ShowFloating()
        {
            if (!Visible) Show();
            TopMost = true;
            AssertTopMost();
        }

        /// <summary>Hides until the next alert/show; keeps the saved "show capsule" setting intact.</summary>
        public void DismissTemporarily()
        {
            Hide();
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _savePositionTimer?.Stop();
                _savePositionTimer?.Dispose();
                _menuDismissTimer?.Dispose();
                _topmostTimer?.Dispose();
                _contextMenu?.Dispose();
                _web?.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}
