using System;
using System.Drawing;
using System.Linq;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

namespace DayRhythm
{
    internal sealed partial class DesktopCapsuleForm
    {
        private const int SettleIntervalMs = 700;
        private const int MaxSettleSamples = 12;
        private Timer _settleTimer;
        private string _displaySignature;
        private int _settleSamples;
        private bool _displayUnstable, _userDragging, _sawMove, _snapping;
        private Point _dragStartAnchor;
        private string _legacyMonitorId;
        private Point _legacyOffsets;

        private void SubscribeDisplayEvents()
        {
            SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged;
            SystemEvents.UserPreferenceChanged += OnUserPreferenceChanged;
            SystemEvents.PowerModeChanged += OnPowerModeChanged;
            SystemEvents.SessionSwitch += OnSessionSwitch;
        }

        private void UnsubscribeDisplayEvents()
        {
            SystemEvents.DisplaySettingsChanged -= OnDisplaySettingsChanged;
            SystemEvents.UserPreferenceChanged -= OnUserPreferenceChanged;
            SystemEvents.PowerModeChanged -= OnPowerModeChanged;
            SystemEvents.SessionSwitch -= OnSessionSwitch;
            _settleTimer?.Dispose();
            _settleTimer = null;
            _displayUnstable = _userDragging = false;
        }

        private void OnDisplaySettingsChanged(object s, EventArgs e) => QueueDisplaySettle();
        // The taskbar can return after the monitor does and shift the working area with no display event.
        private void OnUserPreferenceChanged(object s, UserPreferenceChangedEventArgs e)
        { if (e.Category == UserPreferenceCategory.Desktop) QueueDisplaySettle(); }
        private void OnPowerModeChanged(object s, PowerModeChangedEventArgs e)
        { if (e.Mode == PowerModes.Resume) QueueDisplaySettle(); }
        private void OnSessionSwitch(object s, SessionSwitchEventArgs e)
        {
            if (e.Reason is SessionSwitchReason.SessionUnlock or SessionSwitchReason.ConsoleConnect
                or SessionSwitchReason.RemoteConnect) QueueDisplaySettle();
        }

        private void QueueDisplaySettle()
        {
            if (!IsHandleCreated) return;
            try { BeginInvoke(new Action(BeginDisplaySettle)); }
            catch (InvalidOperationException) { /* handle destroyed before the event was queued */ }
        }

        private void BeginDisplaySettle()
        {
            if (!IsHandleCreated || Disposing || IsDisposed) return;
            _displayUnstable = true;
            _displaySignature = null;
            _settleSamples = 0;
            if (_settleTimer == null)
            {
                _settleTimer = new Timer { Interval = SettleIntervalMs };
                _settleTimer.Tick += OnSettleTick;
            }
            _settleTimer.Stop();
            _settleTimer.Start();
        }

        private void OnSettleTick(object sender, EventArgs e)
        {
            string signature = string.Join("|", Screen.AllScreens.Select(s => $"{MonitorId(s)}{s.Bounds}{s.WorkingArea}"));
            bool stable = signature.Length > 0 && signature == _displaySignature;
            _displaySignature = signature;
            if (!stable && ++_settleSamples < MaxSettleSamples) return;
            _settleTimer.Stop();
            _displayUnstable = false;
            ProjectIntent();
            AssertTopMost();
        }

        // System changes only affect the projected bounds, never the saved settings.
        private void ProjectIntent()
        {
            if (_displayUnstable || _snapping) return;
            if (_userDragging) { PlaceWithin(Screen.FromRectangle(Bounds).WorkingArea, Left, Bottom); return; }

            Screen target = FindIntentScreen() ?? ResolveTargetScreen(_settings.AlertsOnSecondaryScreen);
            Rectangle wa = target.WorkingArea;
            if (_settings.CapsuleOffsetX is int dx && _settings.CapsuleOffsetBottom is int dy)
                PlaceWithin(wa, wa.Left + dx, wa.Bottom - dy);
            else if (_legacyMonitorId != null)
                PlaceWithin(wa, wa.Left + _legacyOffsets.X, wa.Bottom - _legacyOffsets.Y);
            else if (_settings.CapsuleX is int x && _settings.CapsuleY is int y && wa.Contains(x, y))
            {
                PlaceWithin(wa, x, y + TargetSize(wa).Height);  // config from before offsets existed
                if (!_hasValidSize) return;
                // Keep legacy conversion out of unrelated settings saves.
                _legacyMonitorId = MonitorId(target);
                _legacyOffsets = new Point(Left - wa.Left, wa.Bottom - Bottom);
            }
            else
                PlaceWithin(wa, wa.Left + 16, wa.Bottom - 12);
        }

        private Screen FindIntentScreen()
        {
            Screen[] all = Screen.AllScreens;
            string id = _legacyMonitorId ?? _settings.CapsuleMonitorId;
            Screen byId = string.IsNullOrEmpty(id) ? null : all.FirstOrDefault(s => MonitorId(s) == id);
            if (byId != null) return byId;
            // Old config, or the same monitor on another port: fall back to the saved desktop point.
            return _settings.CapsuleX is int x && _settings.CapsuleY is int y
                ? all.FirstOrDefault(s => s.WorkingArea.Contains(x, y)) : null;
        }

        /// <summary>Called only for a real drag or an explicit "move to screen".</summary>
        private void RememberUserPlacement()
        {
            Screen screen = Screen.FromRectangle(Bounds);
            Rectangle wa = screen.WorkingArea;
            _legacyMonitorId = null;
            _settings.CapsuleMonitorId = MonitorId(screen);
            _settings.CapsuleOffsetX = Left - wa.Left;
            _settings.CapsuleOffsetBottom = wa.Bottom - Bottom;
            _settings.CapsuleX = Left;
            _settings.CapsuleY = Top;
            AppConfig.SaveSettings(_settings);
        }

        protected override void WndProc(ref Message message)
        {
            const int WM_MOVING = 0x0216;
            if (_userDragging && message.Msg == WM_MOVING) _sawMove = true;
            base.WndProc(ref message);
        }

        protected override void OnResizeBegin(EventArgs e)
        {
            base.OnResizeBegin(e);
            _userDragging = true;
            _sawMove = false;
            _dragStartAnchor = new Point(Left, Bottom);
        }

        protected override void OnResizeEnd(EventArgs e)
        {
            base.OnResizeEnd(e);
            // A click also runs the native move loop: without movement nothing is saved.
            bool moved = _userDragging && _sawMove && new Point(Left, Bottom) != _dragStartAnchor;
            _userDragging = false;
            if (!CanUpdateVisibleWindow || _displayUnstable) return;
            if (!moved) { ProjectIntent(); return; }
            PlaceWithin(Screen.FromRectangle(Bounds).WorkingArea, Left, Bottom);
            RememberUserPlacement();
        }

        private static string MonitorId(Screen screen)
        {
            var dd = new DISPLAY_DEVICE { cb = Marshal.SizeOf<DISPLAY_DEVICE>() };
            return EnumDisplayDevices(screen.DeviceName, 0, ref dd, 1 /* EDD_GET_DEVICE_INTERFACE_NAME */)
                && !string.IsNullOrEmpty(dd.DeviceID) ? dd.DeviceID : screen.DeviceName;
        }

        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        [return: MarshalAs(UnmanagedType.Bool)]
        private static extern bool EnumDisplayDevices(string device, uint index, ref DISPLAY_DEVICE info, uint flags);

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct DISPLAY_DEVICE
        {
            public int cb;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceString;
            public int StateFlags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceID;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceKey;
        }
    }
}
