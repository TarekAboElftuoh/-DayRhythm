using System;
using System.ComponentModel;
using System.Drawing;
using System.Linq;
using System.Text.Json;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

namespace DayRhythm
{
    // Hosts alert.html as either a full-screen alert or a compact corner card.
    internal sealed class SecondaryScreenAlertForm : Form
    {
        private const string AlertHost = "gen-lang-client-0625331922.web.app";
        private const string AlertUrl = "https://gen-lang-client-0625331922.web.app/alert.html";

        private readonly NativeAlertPayload _payload;
        private readonly Action<NativeAlertPayload> _onDone;
        private readonly Action<NativeAlertPayload, int, bool> _onSnoozed;
        private readonly Action<string> _onDismissed;
        private readonly bool _compact;
        private Screen _target;
        private float _scale;
        private double _cardHeightCssPx = 300;
        private WebView2 _web;
        private Timer _autoClose;
        private Timer _readyGuard; // closes the window when alert.html never answers
        private bool _actionDone;
        private TopmostGuard _topmostGuard;

        private void Place()
        {
            if (!_compact)
            {
                Bounds = _target.Bounds;
                return;
            }
            float scale = _scale;
            Rectangle wa = _target.WorkingArea;
            int margin = (int)Math.Round(20 * scale);
            int w = Math.Min((int)Math.Round(420 * scale), wa.Width - 2 * margin);
            int h = Math.Min((int)Math.Ceiling(_cardHeightCssPx * scale), wa.Height - 2 * margin);
            Bounds = new Rectangle(wa.Right - w - margin, wa.Bottom - h - margin, w, h);
        }

        protected override void OnDpiChanged(DpiChangedEventArgs e)
        {
            base.OnDpiChanged(e);
            _target = Screen.FromRectangle(e.SuggestedRectangle);
            _scale = e.DeviceDpiNew / 96f;
            Place();
        }

        private static bool IsSunTheme(string theme) =>
            string.Equals(theme, "sun", StringComparison.OrdinalIgnoreCase);

        private static Color ThemeBackColor(string theme) =>
            IsSunTheme(theme) ? Color.FromArgb(0xF3, 0xF1, 0xEC) : Color.Black;

        public static Screen FindSecondaryScreen() => Screen.AllScreens.FirstOrDefault(s => !s.Primary);

        public SecondaryScreenAlertForm(
            NativeAlertPayload payload,
            Screen target,
            Action<NativeAlertPayload> onDone,
            Action<NativeAlertPayload, int, bool> onSnoozed,
            Action<string> onDismissed,
            bool compact = false)
        {
            _compact = compact;
            _payload = payload ?? new NativeAlertPayload();
            _onDone = onDone;
            _onSnoozed = onSnoozed;
            _onDismissed = onDismissed;

            AutoScaleMode = AutoScaleMode.None;
            FormBorderStyle = FormBorderStyle.None;
            StartPosition = FormStartPosition.Manual;
            ShowInTaskbar = false;
            TopMost = true;
            BackColor = ThemeBackColor(_payload.theme);
            _target = target;
            _scale = TopmostGuard.ScaleOf(target);
            Place();
        }

        internal void ApplyTheme(string theme)
        {
            if (Disposing || IsDisposed) return;
            string normalized = IsSunTheme(theme) ? "sun" : "amoled";
            _payload.theme = normalized;
            Color bg = ThemeBackColor(normalized);
            BackColor = bg;
            if (_web != null && !_web.IsDisposed) _web.DefaultBackgroundColor = bg;
            try { _web?.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = "alert-theme", theme = normalized })); }
            catch { /* WebView2 closed or is not ready. */ }
        }

        public NativeAlertPayload Payload => _payload;
        [DesignerSerializationVisibility(DesignerSerializationVisibility.Hidden)]
        internal bool MaskPrivateText { get; init; }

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

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            _topmostGuard ??= new TopmostGuard(this);
        }

        protected override void OnHandleDestroyed(EventArgs e)
        {
            _topmostGuard?.Dispose(); _topmostGuard = null;
            base.OnHandleDestroyed(e);
        }

        protected override void OnShown(EventArgs e)
        {
            base.OnShown(e);
            TopmostGuard.Assert(this);
        }

        public async Task LoadAsync(CoreWebView2Environment env, string wwwDir, EventHandler<CoreWebView2ProcessFailedEventArgs> onProcessFailed, Action refreshPresence, Action onUnavailable)
        {
            // Both timers start before the first await: WebView2 itself may hang.
            int seconds = _payload.durationSeconds > 0 ? Math.Min(_payload.durationSeconds, 60) : 60;
            _autoClose = new Timer { Interval = seconds * 1000 };
            _autoClose.Tick += (_, __) => { refreshPresence(); OnAlertTimeout(); };
            _autoClose.Start();
            _readyGuard = new Timer { Interval = 8000 };
            _readyGuard.Tick += (_, __) => { DisposeReadyGuard(); onUnavailable(); };
            _readyGuard.Start();

            _web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = ThemeBackColor(_payload.theme) };
            Controls.Add(_web);
            await _web.EnsureCoreWebView2Async(env);
            if (Disposing || IsDisposed) return;
            CoreWebView2Settings s = _web.CoreWebView2.Settings;
            s.AreDefaultContextMenusEnabled = false;
            s.AreDevToolsEnabled = false;
            s.IsStatusBarEnabled = false;
            s.IsZoomControlEnabled = false;
            _web.CoreWebView2.SetVirtualHostNameToFolderMapping(AlertHost, wwwDir, CoreWebView2HostResourceAccessKind.Allow);
            _web.CoreWebView2.ProcessFailed += onProcessFailed; WebViewGuards.LockDown(_web.CoreWebView2);
            _web.CoreWebView2.WebMessageReceived += OnWebMessage;
            _web.CoreWebView2.NavigationCompleted += (_, e) => { if (!e.IsSuccess) onUnavailable(); };
            // The page requests its data with "alert-ready" once its listener is attached.
            string themeQuery = IsSunTheme(_payload.theme) ? "&theme=sun" : "&theme=amoled";
            _web.CoreWebView2.Navigate(AlertUrl + "?v=" + DateTime.UtcNow.Ticks + (_compact ? "&compact=1" : "") + themeQuery);
        }

        private void OnAlertTimeout()
        {
            DisposeAutoCloseTimer();
            if (Disposing || IsDisposed) return;

            string category = _payload.category?.ToLowerInvariant();
            if (!_actionDone && !_payload.isHydration && category is not ("charge" or "water" or "hydration" or "sun" or "sunlight"))
            {
                _actionDone = true;
                _onSnoozed?.Invoke(_payload, 5, true);
            }
            Close();
        }

        private void DisposeAutoCloseTimer() { _autoClose?.Dispose(); _autoClose = null; }
        private void DisposeReadyGuard() { _readyGuard?.Dispose(); _readyGuard = null; }

        protected override void OnFormClosed(FormClosedEventArgs e) { DisposeAutoCloseTimer(); DisposeReadyGuard(); base.OnFormClosed(e); }

        private void PostAlertState()
        {
            try { _web?.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = "alert-state", alert = _payload.ForAlertWebView(MaskPrivateText) })); }
            catch { /* WebView2 closed or is not ready. */ }
        }

        private void OnWebMessage(object sender, CoreWebView2WebMessageReceivedEventArgs args)
        {
            if (!MainForm.IsAppMessageSource(args.Source)) return;
            string type = "";
            int minutes = 0;
            double height = 0;
            try
            {
                using JsonDocument doc = JsonDocument.Parse(args.TryGetWebMessageAsString() ?? "{}");
                if (doc.RootElement.TryGetProperty("type", out JsonElement t)) type = t.GetString() ?? "";
                if (doc.RootElement.TryGetProperty("minutes", out JsonElement m) && m.ValueKind == JsonValueKind.Number) minutes = m.GetInt32();
                if (doc.RootElement.TryGetProperty("heightCssPx", out JsonElement h) && h.ValueKind == JsonValueKind.Number) height = h.GetDouble();
                else if (doc.RootElement.TryGetProperty("height", out h) && h.ValueKind == JsonValueKind.Number) height = h.GetDouble() / _scale;
            }
            catch { return; }

            BeginInvoke(new Action(() => HandleWebMessage(type, minutes, height)));
        }

        private void HandleWebMessage(string type, int minutes, double height)
        {
            if (Disposing || IsDisposed) return;
            if (type == "alert-ready") { DisposeReadyGuard(); PostAlertState(); return; }
            if (type == "alert-size")
            {
                if (_compact && height > 0) { _cardHeightCssPx = height; Place(); }
                return;
            }

            if (_actionDone || type is not ("alert-primary" or "alert-snooze" or "alert-dismiss")) return;
            _actionDone = true;
            if (type == "alert-primary") _onDone?.Invoke(_payload);
            else if (type == "alert-dismiss") _onDismissed?.Invoke(_payload.occurrenceKey ?? "");
            else _onSnoozed?.Invoke(_payload, minutes > 0 ? minutes : (_payload.snoozeMinutes > 0 ? _payload.snoozeMinutes : 5), false);
            Close();
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                DisposeAutoCloseTimer();
                DisposeReadyGuard();
                _topmostGuard?.Dispose();
                _web?.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}
