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
        private const uint EVENT_SYSTEM_FOREGROUND = 0x0003, WINEVENT_OUTOFCONTEXT = 0;

        private delegate void WinEventProc(IntPtr hook, uint eventType, IntPtr window, int objectId, int childId, uint threadId, uint timestamp);

        [DllImport("user32.dll")]
        private static extern bool SetWindowPos(IntPtr hWnd, IntPtr after, int x, int y, int cx, int cy, uint flags);

        [DllImport("user32.dll")]
        private static extern IntPtr SetWinEventHook(uint eventMin, uint eventMax, IntPtr module, WinEventProc callback,
            uint processId, uint threadId, uint flags);

        [DllImport("user32.dll")]
        private static extern bool UnhookWinEvent(IntPtr hook);

        private IntPtr _foregroundHook;
        private GCHandle _foregroundCallback;
        private Timer _topmostTimer;
        private bool _hasValidSize;
        private double _lastCssW, _lastCssH, _lastCssRadius;

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            SubscribeDisplayEvents();
            WinEventProc callback = OnForegroundChanged;
            _foregroundCallback = GCHandle.Alloc(callback);
            _foregroundHook = SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, IntPtr.Zero,
                callback, 0, 0, WINEVENT_OUTOFCONTEXT);
            if (_foregroundHook == IntPtr.Zero) _foregroundCallback.Free();
        }

        protected override void OnHandleDestroyed(EventArgs e)
        {
            UnsubscribeDisplayEvents();
            if (_foregroundHook != IntPtr.Zero)
            {
                UnhookWinEvent(_foregroundHook);
                _foregroundHook = IntPtr.Zero;
                _foregroundCallback.Free();
            }
            base.OnHandleDestroyed(e);
        }

        private void OnForegroundChanged(IntPtr hook, uint eventType, IntPtr window, int objectId, int childId, uint threadId, uint timestamp)
        {
            if (hook == _foregroundHook) AssertTopMost();
        }

        private void InitTopMostTimer()
        {
            // Re-assert topmost: other apps (browsers, Discord) can steal the top of the z-order.
            _topmostTimer = new Timer { Interval = 2500 };
            _topmostTimer.Tick += (_, __) => AssertTopMost();
            _topmostTimer.Start();
        }

        private bool CanUpdateVisibleWindow => IsHandleCreated && !Disposing && !IsDisposed
            && _settings.ShowDesktopCapsule && Visible;

        internal void AssertTopMost()
        {
            if (!CanUpdateVisibleWindow) return;
            SetWindowPos(Handle, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
        }

        protected override void OnVisibleChanged(EventArgs e)
        {
            base.OnVisibleChanged(e);
            if (!CanUpdateVisibleWindow) return;
            ProjectIntent();
            AssertTopMost();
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
            ProjectIntent();
        }

        private Size TargetSize(Rectangle wa)
        {
            float dpi = DeviceDpi / 96f;
            int w = (int)Math.Ceiling(Math.Min(_hasValidSize ? _lastCssW * dpi : Width, wa.Width));
            int h = (int)Math.Ceiling(Math.Min(_hasValidSize ? _lastCssH * dpi : Height, wa.Height));
            return new Size(w, h);
        }

        private void PlaceWithin(Rectangle wa, int left, int bottom)
        {
            if (wa.Width <= 0 || wa.Height <= 0) return;
            Size target = TargetSize(wa);
            int w = target.Width, h = target.Height;
            // Anchor the bottom-left corner during resize and keep the entire capsule on the monitor.
            int x = Math.Clamp(left, wa.Left, wa.Right - w);
            int y = Math.Clamp(bottom - h, wa.Top, wa.Bottom - h);
            Rectangle constrained = new Rectangle(x, y, w, h);
            if (Bounds != constrained) Bounds = constrained;

            if (!_hasValidSize) return;
            float radius = (float)Math.Min(_lastCssRadius * DeviceDpi / 96f, Math.Min(Width, Height) / 2.0);
            using (GraphicsPath path = LayeredWindowHelper.CreateRoundedPath(new RectangleF(0, 0, Width, Height), radius))
            {
                Region = new Region(path);
            }
        }

        protected override void OnDpiChanged(DpiChangedEventArgs e)
        {
            base.OnDpiChanged(e);
            ProjectIntent();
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

        private void SnapToMonitor(bool preferSecondary)
        {
            Rectangle wa = ResolveTargetScreen(preferSecondary).WorkingArea;
            if (wa.Width <= 0 || wa.Height <= 0) return;
            _snapping = true;
            try { PlaceWithin(wa, wa.Left + 16, wa.Bottom - 12); }
            finally { _snapping = false; }
            RememberUserPlacement();
            ProjectIntent();
        }
    }
}
