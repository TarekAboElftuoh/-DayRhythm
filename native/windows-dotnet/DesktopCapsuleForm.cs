using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Linq;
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
    internal sealed class DesktopCapsuleForm : Form
    {
        private const string CapsuleHost = "gen-lang-client-0625331922.web.app";
        private const string CapsuleUrl = "https://gen-lang-client-0625331922.web.app/capsule.html";
        private const int WM_NCLBUTTONDOWN = 0xA1;
        private const int WM_NCLBUTTONDBLCLK = 0xA3;
        private const int WM_NCRBUTTONUP = 0xA5;
        private const int WM_CONTEXTMENU = 0x7B;
        private const int WM_ENTERSIZEMOVE = 0x231;
        private const int WM_EXITSIZEMOVE = 0x232;
        private const int HTCAPTION = 0x2;

        private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33;
        private const int DWMWA_BORDER_COLOR = 34;
        private const int DWMWCP_DONOTROUND = 1;
        private const int DWMWCP_ROUND = 2;
        private const int DWMWCP_ROUNDSMALL = 3;
        private const uint SWP_NOZORDER = 0x4;
        private const uint RDW_INVALIDATE = 0x1, RDW_UPDATENOW = 0x100, RDW_ALLCHILDREN = 0x80;

        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attr, ref int value, int size);

        [DllImport("user32.dll")]
        private static extern int SetWindowRgn(IntPtr hWnd, IntPtr hRgn, bool redraw);

        [DllImport("gdi32.dll")]
        private static extern IntPtr CreateRoundRectRgn(int l, int t, int r, int b, int w, int h);

        [DllImport("user32.dll")]
        private static extern bool RedrawWindow(IntPtr hWnd, IntPtr rect, IntPtr rgn, uint flags);

        private readonly UserSettings _settings;
        private readonly Action _onOpenMainWindow;
        private readonly Action<bool> _onVisibilityChanged;
        private readonly Action _onQuickWater;
        private readonly Action _onQuickMedication;
        private readonly Action<string, string> _onPrefsChangedByUser;

        private readonly ContextMenuStrip _contextMenu;
        private readonly ToolStripMenuItem _orientHorizItem;
        private readonly ToolStripMenuItem _orientVertItem;
        private readonly ToolStripMenuItem _sizeSmItem;
        private readonly ToolStripMenuItem _sizeMdItem;
        private readonly ToolStripMenuItem _sizeLgItem;
        private readonly Timer _savePositionTimer;

        private WebView2 _web;
        private bool _webReady;
        private CapsuleStatePayload _lastPayload = new CapsuleStatePayload();
        private bool _isVertical;
        private string _sizeMode = "md";
        private bool _hasValidSize;
        private double _lastCssW, _lastCssH, _lastCssRadius;
        private string _lastShape = "rounded";
        private bool _isMoving;
        private bool _sizeApplied;
        private string _appliedKey = "";
        private bool _showWhenSized;
        private bool _sizeWaitExpired;
        private Timer _sizeWaitTimer;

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

            // No hidden WinForms min sizes / font-based rescaling: the page dictates exact pixels.
            AutoScaleMode = AutoScaleMode.None;
            FormBorderStyle = FormBorderStyle.None;
            ControlBox = false;
            MinimizeBox = false;
            MaximizeBox = false;
            Text = "";
            Padding = Padding.Empty;
            MinimumSize = Size.Empty;
            MaximumSize = Size.Empty;
            StartPosition = FormStartPosition.Manual;
            TopMost = true;
            ShowInTaskbar = false;
            // Same surface colour as the app's cards, so nothing flashes while the page loads.
            BackColor = Color.Black;
            Size = new Size(150, 44);

            Font menuFont = new Font("Segoe UI", 9.2f, FontStyle.Regular, GraphicsUnit.Point);
            _contextMenu = new ContextMenuStrip
            {
                RightToLeft = RightToLeft.Yes,
                Renderer = new DayRhythmMenuRenderer(),
                BackColor = Color.Black,
                ForeColor = Color.FromArgb(228, 228, 231),
                Font = menuFont,
                ShowImageMargin = true,
                Padding = new Padding(2, 4, 2, 4),
            };

            ToolStripMenuItem openMainItem = CreateMenuItem("فتح لوحة إيقاع اليوم", (_, __) => _onOpenMainWindow?.Invoke());
            _orientHorizItem = CreateMenuItem("عرضي (أفقي)", (_, __) => SetOrientation(vertical: false));
            _orientVertItem = CreateMenuItem("طولي (رأسي)", (_, __) => SetOrientation(vertical: true));
            _sizeSmItem = CreateMenuItem("حجم صغير", (_, __) => SetSizeMode("sm"));
            _sizeMdItem = CreateMenuItem("حجم متوسط", (_, __) => SetSizeMode("md"));
            _sizeLgItem = CreateMenuItem("حجم كبير", (_, __) => SetSizeMode("lg"));
            ToolStripMenuItem moveSecondaryItem = CreateMenuItem("نقل للشاشة الثانية", (_, __) => SnapToMonitor(preferSecondary: true));
            ToolStripMenuItem movePrimaryItem = CreateMenuItem("نقل للشاشة الرئيسية", (_, __) => SnapToMonitor(preferSecondary: false));
            ToolStripMenuItem hideItem = CreateMenuItem("إخفاء الكبسولة", (_, __) => HideCapsuleByUser());

            _contextMenu.Items.Add(openMainItem);
            _contextMenu.Items.Add(new ToolStripSeparator());
            _contextMenu.Items.Add(_orientHorizItem);
            _contextMenu.Items.Add(_orientVertItem);
            _contextMenu.Items.Add(new ToolStripSeparator());
            _contextMenu.Items.Add(_sizeSmItem);
            _contextMenu.Items.Add(_sizeMdItem);
            _contextMenu.Items.Add(_sizeLgItem);
            _contextMenu.Items.Add(new ToolStripSeparator());
            if (Screen.AllScreens.Length > 1)
            {
                _contextMenu.Items.Add(moveSecondaryItem);
                _contextMenu.Items.Add(movePrimaryItem);
                _contextMenu.Items.Add(new ToolStripSeparator());
            }
            _contextMenu.Items.Add(hideItem);
            SyncMenuCheckmarks();

            // Persist the position shortly after a drag ends (a native caption drag sends no MouseUp).
            _savePositionTimer = new Timer { Interval = 400 };
            _savePositionTimer.Tick += (_, __) =>
            {
                _savePositionTimer.Stop();
                _settings.CapsuleX = Location.X;
                _settings.CapsuleY = Location.Y;
                AppConfig.SaveSettings(_settings);
            };
            LocationChanged += (_, __) =>
            {
                if (!Visible) return;
                _savePositionTimer.Stop();
                _savePositionTimer.Start();
            };

            // The window is WS_EX_NOACTIVATE, so WinForms never sees "click elsewhere" and the menu
            // stayed open. Poll the mouse while it is open: any press outside the menu closes it
            // (covers desktop, other apps and other WebView2 surfaces).
            _menuDismissTimer = new Timer { Interval = 30 };
            _menuDismissTimer.Tick += (_, __) =>
            {
                if (!_contextMenu.Visible) { _menuDismissTimer.Stop(); return; }
                bool pressed = (GetAsyncKeyState(0x01) & 0x8000) != 0
                            || (GetAsyncKeyState(0x02) & 0x8000) != 0
                            || (GetAsyncKeyState(0x04) & 0x8000) != 0;
                if (pressed && !_contextMenu.Bounds.Contains(Cursor.Position)) _contextMenu.Close();
            };
            _contextMenu.Closed += (_, __) => _menuDismissTimer.Stop();

            // Re-assert topmost: other apps (browsers, Discord) can steal the top of the z-order.
            _topmostTimer = new Timer { Interval = 2500 };
            _topmostTimer.Tick += (_, __) => { if (Visible && !_isMoving) AssertTopMost(); };
            _topmostTimer.Start();

            // Safety net: if the page never reports a size, show anyway after 4s so the capsule can't stay invisible.
            _sizeWaitTimer = new Timer { Interval = 4000 };
            _sizeWaitTimer.Tick += (_, __) =>
            {
                _sizeWaitTimer.Stop();
                _sizeWaitExpired = true;
                if (_showWhenSized) { _showWhenSized = false; Show(); }
            };
            _sizeWaitTimer.Start();

            RestoreSavedPosition();
        }

        private static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
        private const uint SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOACTIVATE = 0x10, SWP_SHOWWINDOW = 0x40;

        [DllImport("user32.dll")]
        private static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);

        [DllImport("user32.dll")]
        private static extern short GetAsyncKeyState(int vKey);

        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [DllImport("user32.dll")]
        private static extern IntPtr SendMessage(IntPtr hWnd, int msg, IntPtr wParam, IntPtr lParam);

        private readonly Timer _menuDismissTimer;
        private readonly Timer _topmostTimer;

        private void AssertTopMost()
        {
            if (!IsHandleCreated || IsDisposed) return;
            SetWindowPos(Handle, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
        }

        protected override void OnVisibleChanged(EventArgs e)
        {
            base.OnVisibleChanged(e);
            if (Visible) AssertTopMost();
        }

        protected override bool ShowWithoutActivation => true;

        // Stay hidden until the page reports its first real size (no 150x44 placeholder flash).
        // Not Opacity=0: that makes the window layered, which kills DWM rounding.
        protected override void SetVisibleCore(bool value)
        {
            if (value && !_hasValidSize && !_sizeWaitExpired)
            {
                _showWhenSized = true;
                if (!IsHandleCreated) CreateHandle();
                base.SetVisibleCore(false);
                return;
            }
            base.SetVisibleCore(value);
        }

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            _appliedKey = "";
            ApplyStoredSize();
        }

        protected override void WndProc(ref Message m)
        {
            switch (m.Msg)
            {
                case WM_NCLBUTTONDBLCLK:
                    if ((int)m.WParam == HTCAPTION) { _onOpenMainWindow?.Invoke(); m.Result = IntPtr.Zero; return; }
                    break;
                case WM_NCRBUTTONUP:
                    if ((int)m.WParam == HTCAPTION) { ShowContextMenu(); m.Result = IntPtr.Zero; return; }
                    break;
                case WM_CONTEXTMENU:
                    m.Result = IntPtr.Zero; // never show the system menu
                    return;
                case WM_ENTERSIZEMOVE:
                    _isMoving = true;
                    break;
                case WM_EXITSIZEMOVE:
                    _isMoving = false;
                    ApplyStoredSize();
                    break;
            }
            base.WndProc(ref m);
        }

        private void ShowContextMenu()
        {
            SyncMenuCheckmarks();
            _contextMenu.Show(Cursor.Position);
            _menuDismissTimer.Start();
        }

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
                    Margin = Padding.Empty,
                    Padding = Padding.Empty,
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
                    string shape = msg.TryGetProperty("shape", out JsonElement sh) ? sh.GetString() : null;
                    ApplyContentSize(w, h, r, shape);
                    break;
                }
                case "alarm_dismiss":
                    DismissTemporarily();
                    break;
                case "capsule-menu":
                case "capsule-context-menu":
                    ShowContextMenu();
                    break;
                case "capsule-drag":
                    BeginInvoke(new Action(() =>
                    {
                        if (!IsHandleCreated || IsDisposed) return;
                        ReleaseCapture();
                        SendMessage(Handle, WM_NCLBUTTONDOWN, (IntPtr)HTCAPTION, IntPtr.Zero);
                    }));
                    break;
                case "capsule-open":
                    _onOpenMainWindow?.Invoke();
                    break;
            }
        }

        /// <summary>Fits the window to the page's content (CSS px → device px) and rounds the corners.</summary>
        private void ApplyContentSize(double cssW, double cssH, double cssRadius, string shape = null)
        {
            if (!string.IsNullOrWhiteSpace(shape)) _lastShape = shape;
            // Reject only degenerate sizes (0, negative, NaN). A real capsule can be narrower than 100px
            // (vertical, or small horizontal with one short timer); dropping those left the window at the
            // old bounds and cut the capsule in half.
            if (!(cssW > 0 && cssH > 0)) return;
            _lastCssW = cssW;
            _lastCssH = cssH;
            _lastCssRadius = cssRadius;
            _hasValidSize = true;
            ApplyStoredSize();
            if (_showWhenSized)
            {
                _showWhenSized = false;
                Show();
            }
        }

        private bool UseNativeCorners() =>
            Environment.OSVersion.Version.Build >= 22000
            && (_lastShape == "rounded" || _lastShape == "compact");

        private void SetDwmInt(int attr, int value)
        {
            if (!IsHandleCreated) return;
            try { DwmSetWindowAttribute(Handle, attr, ref value, sizeof(int)); } catch { }
        }

        /// <summary>COLORREF (0x00BBGGRR): tint blended over black (DWM border takes no alpha).</summary>
        private static int Tint(int r, int g, int b, double a) =>
            (int)Math.Round(r * a) | ((int)Math.Round(g * a) << 8) | ((int)Math.Round(b * a) << 16);

        private void UpdateBorderColor()
        {
            if (!UseNativeCorners()) return;
            int c = _lastPayload.isUrgent ? Tint(0xFF, 0x6B, 0x6B, 0.35)
                  : _lastPayload.isNow ? Tint(0x4A, 0xDE, 0x80, 0.35)
                  : Tint(255, 255, 255, 0.08);
            SetDwmInt(DWMWA_BORDER_COLOR, c);
        }

        /// <summary>Re-applies the last valid content size at the current DPI (bounds + rounded region).</summary>
        private void ApplyStoredSize()
        {
            // While the user drags, only the size is stored; it is applied on WM_EXITSIZEMOVE.
            if (!_hasValidSize || _isMoving) return;
            float dpi = DeviceDpi / 96f;
            Rectangle wa = Screen.FromPoint(Location).WorkingArea;
            // Exact rounded size, no slack: the page shell fills the window and draws its own inset ring.
            // Ceiling (with epsilon for float noise): at fractional DPI (125%/150%) rounding down clipped content by 1px.
            int w = Math.Max(1, Math.Min((int)Math.Ceiling(_lastCssW * dpi - 0.001), wa.Width));
            int h = Math.Max(1, Math.Min((int)Math.Ceiling(_lastCssH * dpi - 0.001), wa.Height));
            float radius = Math.Min((float)(_lastCssRadius * dpi), Math.Min(w, h) / 2f);
            bool native = UseNativeCorners();
            string key = $"{w}x{h}|{radius:0.##}|{_lastShape}|{native}";
            if (IsHandleCreated && key == _appliedKey) return;

            // First apply keeps the saved/snapped position (placeholder size must not shift it). Later
            // resizes anchor the RIGHT edge (RTL) and keep the bottom edge, clamped inside the working area.
            int newX, newY;
            if (!_sizeApplied)
            {
                newX = Math.Min(Math.Max(Location.X, wa.Left), wa.Right - w);
                newY = Math.Min(Math.Max(Location.Y, wa.Top), wa.Bottom - h);
            }
            else
            {
                newX = Math.Min(Math.Max(Location.X + Width - w, wa.Left), wa.Right - w);
                newY = Math.Min(Math.Max(Location.Y + Height - h, wa.Top), wa.Bottom - h);
            }

            if (!IsHandleCreated)
            {
                Bounds = new Rectangle(newX, newY, w, h);
                return; // OnHandleCreated re-applies with the DWM/region state
            }

            IntPtr hwnd = Handle;
            if (native)
            {
                SetWindowRgn(hwnd, IntPtr.Zero, false);
                SetDwmInt(DWMWA_WINDOW_CORNER_PREFERENCE, _lastShape == "compact" ? DWMWCP_ROUNDSMALL : DWMWCP_ROUND);
                UpdateBorderColor();
            }
            else
            {
                if (Environment.OSVersion.Version.Build >= 22000) SetDwmInt(DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_DONOTROUND);
                int d = Math.Max(1, (int)Math.Round(radius * 2));
                // The OS owns the HRGN after SetWindowRgn; right/bottom are exclusive, hence +1.
                SetWindowRgn(hwnd, CreateRoundRectRgn(0, 0, w + 1, h + 1, d, d), false);
            }
            SetWindowPos(hwnd, IntPtr.Zero, newX, newY, w, h, SWP_NOZORDER | SWP_NOACTIVATE);
            RedrawWindow(hwnd, IntPtr.Zero, IntPtr.Zero, RDW_INVALIDATE | RDW_ALLCHILDREN | RDW_UPDATENOW);
            _appliedKey = key;
            _sizeApplied = true;
        }

        protected override void OnDpiChanged(DpiChangedEventArgs e)
        {
            base.OnDpiChanged(e);
            ApplyStoredSize();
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

        private static ToolStripMenuItem CreateMenuItem(string text, EventHandler onClick)
        {
            return new ToolStripMenuItem(text, null, onClick)
            {
                Padding = new Padding(4, 4, 4, 4),
            };
        }

        private void SyncMenuCheckmarks()
        {
            _orientHorizItem.Checked = !_isVertical;
            _orientVertItem.Checked = _isVertical;
            _sizeSmItem.Checked = _sizeMode == "sm";
            _sizeMdItem.Checked = _sizeMode == "md";
            _sizeLgItem.Checked = _sizeMode == "lg";
        }

        private static string NormalizeSize(string s)
        {
            if (string.Equals(s, "sm", StringComparison.OrdinalIgnoreCase)) return "sm";
            if (string.Equals(s, "lg", StringComparison.OrdinalIgnoreCase)) return "lg";
            return "md";
        }

        // A right-click change used to stay inside this window only: the main app kept pushing its
        // own (old) orientation/size back a few seconds later, so the change never "took". The app
        // is now told, so it adopts the choice and syncs it to the phone as well.
        private void SetOrientation(bool vertical)
        {
            _isVertical = vertical;
            _settings.CapsuleOrientation = vertical ? "vertical" : "horizontal";
            AppConfig.SaveSettings(_settings);
            SyncMenuCheckmarks();
            PushStateToWeb();
            _onPrefsChangedByUser?.Invoke(_settings.CapsuleOrientation, _sizeMode);
        }

        private void SetSizeMode(string mode)
        {
            _sizeMode = NormalizeSize(mode);
            _settings.CapsuleSize = _sizeMode;
            AppConfig.SaveSettings(_settings);
            SyncMenuCheckmarks();
            PushStateToWeb();
            _onPrefsChangedByUser?.Invoke(_isVertical ? "vertical" : "horizontal", _sizeMode);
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
            UpdateBorderColor();
        }

        public void ShowFloating()
        {
            if (!Visible) Show();
            TopMost = true;
            AssertTopMost();
        }

        private void HideCapsuleByUser()
        {
            _showWhenSized = false;
            Hide();
            _settings.ShowDesktopCapsule = false;
            AppConfig.SaveSettings(_settings);
            _onVisibilityChanged?.Invoke(false);
        }

        /// <summary>Hides until the next alert/show; keeps the saved "show capsule" setting intact.</summary>
        public void DismissTemporarily()
        {
            _showWhenSized = false;
            Hide();
        }

        private Screen ResolveTargetScreen(bool preferSecondary)
        {
            if (preferSecondary)
            {
                Screen secondary = Screen.AllScreens.FirstOrDefault(s => !s.Primary);
                if (secondary != null) return secondary;
            }
            return Screen.PrimaryScreen ?? Screen.AllScreens.First();
        }

        private void RestoreSavedPosition()
        {
            if (_settings.CapsuleX.HasValue && _settings.CapsuleY.HasValue)
            {
                Point saved = new Point(_settings.CapsuleX.Value, _settings.CapsuleY.Value);
                foreach (Screen scr in Screen.AllScreens)
                {
                    if (scr.WorkingArea.IntersectsWith(new Rectangle(saved, Size)))
                    {
                        Location = saved;
                        return;
                    }
                }
            }
            SnapToMonitor(_settings.AlertsOnSecondaryScreen);
        }

        public void SnapToMonitor(bool preferSecondary)
        {
            Rectangle wa = ResolveTargetScreen(preferSecondary).WorkingArea;
            Location = new Point(wa.Left + 16, wa.Bottom - Height - 12);
            _settings.CapsuleX = Location.X;
            _settings.CapsuleY = Location.Y;
            AppConfig.SaveSettings(_settings);
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                _savePositionTimer?.Stop();
                _savePositionTimer?.Dispose();
                _menuDismissTimer?.Dispose();
                _topmostTimer?.Dispose();
                _sizeWaitTimer?.Dispose();
                _contextMenu?.Dispose();
                _web?.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}
