using System;
using System.Drawing;
using System.Linq;
using System.Windows.Forms;
using Microsoft.Win32;

namespace DayRhythm
{
    // Where the card sits, and what happens when the monitors change under it.
    internal sealed partial class SecondaryScreenAlertForm
    {
        /// <summary>The full-screen card's monitor is gone: the host shows the alert again elsewhere.</summary>
        internal event Action TargetLost;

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

        protected override void OnHandleCreated(EventArgs e)
        {
            base.OnHandleCreated(e);
            _topmostGuard ??= new TopmostGuard(this);
            SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged;
        }

        protected override void OnHandleDestroyed(EventArgs e)
        {
            SystemEvents.DisplaySettingsChanged -= OnDisplaySettingsChanged;
            _topmostGuard?.Dispose(); _topmostGuard = null;
            base.OnHandleDestroyed(e);
        }

        private void OnDisplaySettingsChanged(object sender, EventArgs e)
        {
            try { BeginInvoke(new Action(RefreshTarget)); }
            catch (InvalidOperationException) { /* handle destroyed before the event was queued */ }
        }

        // A Screen is a snapshot: look the monitor up again after every change.
        private void RefreshTarget()
        {
            if (Disposing || IsDisposed) return;
            Screen next = _compact ? Screen.PrimaryScreen
                : Screen.AllScreens.FirstOrDefault(s => !s.Primary && s.DeviceName == _target.DeviceName);
            if (next == null)
            {
                if (!_compact) TargetLost?.Invoke();
                return;
            }
            _target = next;
            _scale = TopmostGuard.ScaleOf(next);
            Place();
        }
    }
}
