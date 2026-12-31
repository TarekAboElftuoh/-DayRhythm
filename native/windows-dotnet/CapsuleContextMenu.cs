using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace DayRhythm
{
    internal sealed partial class DesktopCapsuleForm
    {
        [DllImport("user32.dll")]
        private static extern short GetAsyncKeyState(int vKey);

        private ContextMenuStrip _contextMenu;
        private ToolStripMenuItem _orientHorizItem;
        private ToolStripMenuItem _orientVertItem;
        private ToolStripMenuItem _sizeSmItem;
        private ToolStripMenuItem _sizeMdItem;
        private ToolStripMenuItem _sizeLgItem;
        private Timer _menuDismissTimer;

        // Shared: a font per menu leaked on every WebView recovery.
        private static readonly Font MenuFont = new Font("Segoe UI", 9.2f, FontStyle.Regular, GraphicsUnit.Point);

        private void BuildContextMenu()
        {
            _contextMenu = new ContextMenuStrip
            {
                RightToLeft = RightToLeft.Yes,
                Renderer = new DayRhythmMenuRenderer(),
                BackColor = Color.Black,
                ForeColor = Color.FromArgb(228, 228, 231),
                Font = MenuFont,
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
            _contextMenu.Items.Add(CreateMenuItem("شربت كوب ماء", (_, __) => _onQuickWater?.Invoke()));
            _contextMenu.Items.Add(CreateMenuItem("أخذت الجرعة", (_, __) => _onQuickMedication?.Invoke()));
            _contextMenu.Items.Add(new ToolStripSeparator());
            _contextMenu.Items.Add(_orientHorizItem);
            _contextMenu.Items.Add(_orientVertItem);
            _contextMenu.Items.Add(new ToolStripSeparator());
            _contextMenu.Items.Add(_sizeSmItem);
            _contextMenu.Items.Add(_sizeMdItem);
            _contextMenu.Items.Add(_sizeLgItem);
            _contextMenu.Items.Add(new ToolStripSeparator());
            _contextMenu.Items.Add(CreateShimmerItem());
            _contextMenu.Items.Add(new ToolStripSeparator());
            var monitorSeparator = new ToolStripSeparator();
            _contextMenu.Items.Add(moveSecondaryItem);
            _contextMenu.Items.Add(movePrimaryItem);
            _contextMenu.Items.Add(monitorSeparator);
            // Asked on every open: a second screen may be plugged in after start.
            _contextMenu.Opening += (_, __) => moveSecondaryItem.Visible =
                movePrimaryItem.Visible = monitorSeparator.Visible = Screen.AllScreens.Length > 1;
            _contextMenu.Items.Add(hideItem);
            SyncMenuCheckmarks();
        }

        private void InitMenuDismissTimer()
        {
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
            _shimmerItem.Checked = _settings.CapsuleShimmerEnabled;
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

        private void HideCapsuleByUser()
        {
            Hide();
            _settings.ShowDesktopCapsule = false;
            AppConfig.SaveSettings(_settings);
            _onVisibilityChanged?.Invoke(false);
        }
    }
}
