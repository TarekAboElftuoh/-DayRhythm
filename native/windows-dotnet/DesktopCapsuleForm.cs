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
            InitMenuDismissTimer();
            InitTopMostTimer();

            ProjectIntent();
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

        public async Task AttachWebContentAsync(CoreWebView2Environment env, string wwwDir, EventHandler<CoreWebView2ProcessFailedEventArgs> onProcessFailed)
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
                if (IsDisposed || Disposing || _web?.CoreWebView2 == null) return;
                CoreWebView2Settings s = _web.CoreWebView2.Settings;
                s.AreDefaultContextMenusEnabled = false;
                s.AreDevToolsEnabled = false;
                s.IsStatusBarEnabled = false;
                s.IsZoomControlEnabled = false;
                s.AreBrowserAcceleratorKeysEnabled = false;
                _web.CoreWebView2.ProcessFailed += onProcessFailed;
                WebViewGuards.LockDown(_web.CoreWebView2);
                _web.CoreWebView2.WebMessageReceived += OnWebMessage;
                _web.CoreWebView2.NavigationCompleted += (_, args) =>
                {
                    _webReady = args.IsSuccess;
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
            if (!MainForm.IsAppMessageSource(args.Source)) return;
            try
            {
                string raw = args.TryGetWebMessageAsString();
                if (string.IsNullOrWhiteSpace(raw)) return;
                using JsonDocument doc = JsonDocument.Parse(raw);
                JsonElement message = doc.RootElement.Clone();
                BeginInvoke(new Action(() => { if (!Disposing && !IsDisposed) HandleWebMessageSafely(message); }));
            }
            catch { /* Ignore malformed messages and closing handles. */ }
        }

        private void HandleWebMessageSafely(JsonElement msg)
        {
            try { HandleWebMessage(msg); }
            catch (Exception ex) when (ex is JsonException or InvalidOperationException or ArgumentException or System.Collections.Generic.KeyNotFoundException) { }
        }

        private void HandleWebMessage(JsonElement msg)
        {
            string type = msg.TryGetProperty("type", out JsonElement t) ? t.GetString() : "";
            if (TryHandleFocusMessage(type, msg)) return;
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
                case "capsule-drag":
                    ReleaseCapture();
                    SendMessage(Handle, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero);
                    break;
                case "capsule-menu":
                    SyncMenuCheckmarks();
                    bool keyboard = msg.TryGetProperty("keyboard", out var input) && input.ValueKind == JsonValueKind.True;
                    _contextMenu.Show(keyboard ? new Point(Left, Bottom) : Cursor.Position);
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
            StampLocalPrefs();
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

        internal void RefreshDisplayPlacement() => QueueDisplaySettle();

        public void ShowFloating()
        {
            if (!_settings.ShowDesktopCapsule || _presentationPrivacy) return;
            if (!Visible) Show();
            TopMost = true;
            AssertTopMost();
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _menuDismissTimer?.Dispose();
                _topmostTimer?.Dispose();
                _contextMenu?.Dispose();
                _web?.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}
