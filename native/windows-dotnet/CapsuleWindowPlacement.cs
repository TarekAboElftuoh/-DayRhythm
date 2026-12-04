using System;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace DayRhythm
{
    internal sealed partial class DesktopCapsuleForm
    {
        private static readonly IntPtr HWND_TOPMOST = new IntPtr(-1);
        private const uint SWP_NOSIZE = 0x1, SWP_NOMOVE = 0x2, SWP_NOACTIVATE = 0x10, SWP_SHOWWINDOW = 0x40;

        [DllImport("user32.dll")]
        private static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);

        private Timer _savePositionTimer;
        private Timer _topmostTimer;
        private bool _hasValidSize;
        private double _lastCssW, _lastCssH, _lastCssRadius;

        private void InitSavePositionTimer()
        {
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
        }

        private void InitTopMostTimer()
        {
            // Re-assert topmost: other apps (browsers, Discord) can steal the top of the z-order.
            _topmostTimer = new Timer { Interval = 2500 };
            _topmostTimer.Tick += (_, __) => { if (Visible) AssertTopMost(); };
            _topmostTimer.Start();
        }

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

        /// <summary>Fits the window to the page's content (CSS px → device px) and rounds the corners.</summary>
        private void ApplyContentSize(double cssW, double cssH, double cssRadius)
        {
            // Reject only degenerate sizes (0, negative, NaN). A real capsule can be narrower than 100px
            // (vertical, or small horizontal with one short timer); dropping those left the window at the
            // old bounds and cut the capsule in half.
            if (!(cssW > 0 && cssH > 0)) return;
            _lastCssW = cssW;
            _lastCssH = cssH;
            _lastCssRadius = cssRadius;
            _hasValidSize = true;
            ApplyStoredSize();
        }

        /// <summary>Re-applies the last valid content size at the current DPI (bounds + rounded region).</summary>
        private void ApplyStoredSize()
        {
            if (!_hasValidSize) return;
            float dpi = DeviceDpi / 96f;
            Rectangle wa = Screen.FromPoint(Location).WorkingArea;
            int w = Math.Min((int)Math.Ceiling(_lastCssW * dpi), wa.Width);
            int h = Math.Min((int)Math.Ceiling(_lastCssH * dpi), wa.Height);
            // Keep the bottom-left corner in place when the capsule grows or shrinks, but always keep the
            // whole window inside the working area so growth never pushes part of it off-screen.
            int newX = Math.Min(Math.Max(Location.X, wa.Left), wa.Right - w);
            int newY = Math.Min(Math.Max(Location.Y + Height - h, wa.Top), wa.Bottom - h);
            Bounds = new Rectangle(newX, newY, w, h);
            float radius = (float)Math.Min(_lastCssRadius * dpi, Math.Min(w, h) / 2.0);
            using (GraphicsPath path = LayeredWindowHelper.CreateRoundedPath(new RectangleF(0, 0, w, h), radius))
            {
                Region = new Region(path);
            }
        }

        protected override void OnDpiChanged(DpiChangedEventArgs e)
        {
            base.OnDpiChanged(e);
            ApplyStoredSize();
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
    }
}
