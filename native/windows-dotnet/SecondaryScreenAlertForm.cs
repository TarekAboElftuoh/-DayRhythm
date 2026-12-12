using System;
using System.Drawing;
using System.Linq;
using System.Runtime.InteropServices;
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
        private bool _actionDone;

        [DllImport("user32.dll")]
        private static extern IntPtr MonitorFromPoint(Point pt, uint flags);

        [DllImport("shcore.dll")]
        private static extern int GetDpiForMonitor(IntPtr monitor, int dpiType, out uint dpiX, out uint dpiY);

        /// <summary>DPI scale of the target monitor (150% → 1.5); the form may not be on it yet.</summary>
        private static float ScaleOf(Screen screen)
        {
            try
            {
                IntPtr monitor = MonitorFromPoint(new Point(screen.Bounds.Left + 1, screen.Bounds.Top + 1), 2);
                if (GetDpiForMonitor(monitor, 0, out uint dpi, out _) == 0 && dpi > 0) return dpi / 96f;
            }
            catch { /* Fall back to 100% scaling. */ }
            return 1f;
        }

        /// <summary>Bottom-end corner: 420 logical px wide, as tall as the card (300 until the page reports it).</summary>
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
            BackColor = Color.Black;
            _target = target;
            _scale = ScaleOf(target);
            Place();
        }

        public NativeAlertPayload Payload => _payload;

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

        public async Task LoadAsync(CoreWebView2Environment env, string wwwDir)
        {
            _web = new WebView2 { Dock = DockStyle.Fill, DefaultBackgroundColor = Color.Black };
            Controls.Add(_web);
            await _web.EnsureCoreWebView2Async(env);
            if (Disposing || IsDisposed) return;
            CoreWebView2Settings s = _web.CoreWebView2.Settings;
            s.AreDefaultContextMenusEnabled = false;
            s.AreDevToolsEnabled = false;
            s.IsStatusBarEnabled = false;
            s.IsZoomControlEnabled = false;
            _web.CoreWebView2.SetVirtualHostNameToFolderMapping(AlertHost, wwwDir, CoreWebView2HostResourceAccessKind.Allow);
            _web.CoreWebView2.WebMessageReceived += OnWebMessage;
            // The page requests its data with "alert-ready" once its listener is attached.
            _web.CoreWebView2.Navigate(AlertUrl + "?v=" + DateTime.UtcNow.Ticks + (_compact ? "&compact=1" : ""));

            int seconds = _payload.durationSeconds > 0 ? Math.Min(_payload.durationSeconds, 60) : 60;
            _autoClose = new Timer { Interval = seconds * 1000 };
            _autoClose.Tick += (_, __) => OnAlertTimeout();
            _autoClose.Start();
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

        private void DisposeAutoCloseTimer()
        {
            _autoClose?.Dispose();
            _autoClose = null;
        }

        protected override void OnFormClosed(FormClosedEventArgs e)
        {
            DisposeAutoCloseTimer();
            base.OnFormClosed(e);
        }

        private void PostAlertState()
        {
            try
            {
                _web?.CoreWebView2?.PostWebMessageAsJson(JsonSerializer.Serialize(new { type = "alert-state", alert = _payload.ForAlertWebView() }));
            }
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
            catch
            {
                return;
            }

            if (type == "alert-ready")
            {
                PostAlertState();
                return;
            }

            if (type == "alert-size")
            {
                if (_compact && height > 0)
                {
                    _cardHeightCssPx = height;
                    Place();
                }
                return;
            }

            if (_actionDone) return;
            switch (type)
            {
                case "alert-primary":
                    _actionDone = true;
                    // One event with every id: the web completes the item and dismisses its occurrenceKey.
                    _onDone?.Invoke(_payload);
                    Close();
                    break;
                case "alert-snooze":
                    _actionDone = true;
                    _onSnoozed?.Invoke(_payload, minutes > 0 ? minutes : (_payload.snoozeMinutes > 0 ? _payload.snoozeMinutes : 5), false);
                    Close();
                    break;
                case "alert-dismiss":
                    _actionDone = true;
                    _onDismissed?.Invoke(_payload.occurrenceKey ?? "");
                    Close();
                    break;
            }
        }

        protected override void Dispose(bool disposing)
        {
            if (disposing)
            {
                DisposeAutoCloseTimer();
                _web?.Dispose();
            }
            base.Dispose(disposing);
        }
    }
}
