using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;
using Microsoft.Win32;

namespace DayRhythm
{
    internal sealed class WindowsPresenceService : IDisposable
    {
        private const uint IdleThresholdMs = 5 * 60 * 1000;
        private readonly Form _owner;
        private readonly Timer _timer = new() { Interval = 1000 };
        private bool _locked;
        private bool _started;
        private bool _disposed;
        private bool _subscribed;
        private uint? _idleInputTick;
        private Snapshot _current = new(false, false, null);

        internal event Action Changed;
        internal bool Locked => _current.Locked;
        internal bool Presenting => _current.Presenting;

        private sealed record Snapshot(bool Locked, bool Presenting, long? IdleSinceMs);

        [StructLayout(LayoutKind.Sequential)]
        private struct LastInputInfo
        {
            internal uint Size;
            internal uint Tick;
        }

        private enum NotificationState { NotPresent = 1, Busy, FullScreen, Presentation }

        [DllImport("user32.dll")]
        private static extern bool GetLastInputInfo(ref LastInputInfo info);

        [DllImport("shell32.dll")]
        private static extern int SHQueryUserNotificationState(out NotificationState state);

        [StructLayout(LayoutKind.Explicit)]
        private struct SessionInfoHeader
        {
            [FieldOffset(0)] internal uint Level;
            // WTSINFOEXW.Data is aligned on 8 bytes. SessionFlags follows SessionId and SessionState.
            [FieldOffset(16)] internal int SessionFlags;
        }

        [DllImport("wtsapi32.dll", ExactSpelling = true)]
        private static extern bool WTSQuerySessionInformationW(IntPtr server, uint session, int infoClass,
            out IntPtr buffer, out uint bytes);

        [DllImport("wtsapi32.dll")]
        private static extern void WTSFreeMemory(IntPtr buffer);

        internal WindowsPresenceService(Form owner)
        {
            _owner = owner;
            _timer.Tick += (_, _) => Refresh();
        }

        internal void Start()
        {
            if (_started || _disposed) return;
            _started = true;
            try
            {
                SystemEvents.SessionSwitch += OnSessionSwitch;
                _subscribed = true;
            }
            catch (Exception ex) when (ex is InvalidOperationException or ExternalException) { /* Session notifications can be unavailable outside an interactive desktop. */ }
            ReadSessionLock();
            Refresh();
            _timer.Start();
        }

        private void ReadSessionLock()
        {
            const int sessionInfoEx = 25;
            try
            {
                if (!WTSQuerySessionInformationW(IntPtr.Zero, uint.MaxValue, sessionInfoEx, out var buffer, out uint bytes)) return;
                try
                {
                    if (bytes < Marshal.SizeOf<SessionInfoHeader>()) return;
                    var info = Marshal.PtrToStructure<SessionInfoHeader>(buffer);
                    if (info.Level == 1 && info.SessionFlags is 0 or 1) _locked = info.SessionFlags == 0;
                }
                finally { WTSFreeMemory(buffer); }
            }
            catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException) { }
        }

        private void OnSessionSwitch(object sender, SessionSwitchEventArgs args)
        {
            if (args.Reason is not (SessionSwitchReason.SessionLock or SessionSwitchReason.SessionUnlock)) return;
            if (!_owner.IsHandleCreated || _owner.IsDisposed) return;
            try
            {
                _owner.BeginInvoke(new Action(() =>
                {
                    if (!_started) return;
                    _locked = args.Reason == SessionSwitchReason.SessionLock;
                    Refresh();
                }));
            }
            catch (Exception ex) when (ex is InvalidOperationException or ObjectDisposedException) { /* The form is closing. */ }
        }

        internal void Refresh(bool recheckSession = false)
        {
            if (!_started) return;
            if (recheckSession || !_subscribed) ReadSessionLock();
            bool presenting = _current.Presenting;
            try
            {
                if (SHQueryUserNotificationState(out var state) == 0)
                {
                    // Shell reports LOCK as NOT_PRESENT. Preserve the last presentation state until unlock.
                    if (state != NotificationState.NotPresent)
                        // Busy/FullScreen = fullscreen video or game: capsule and alerts must stay visible.
                        // Only explicit Presentation Mode (projector/screen-share) hides content.
                        presenting = state == NotificationState.Presentation;
                }
            }
            catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException) { }

            var input = new LastInputInfo { Size = (uint)Marshal.SizeOf<LastInputInfo>() };
            long? idleSince = _current.IdleSinceMs;
            try
            {
                if (GetLastInputInfo(ref input))
                {
                    uint elapsed = unchecked((uint)Environment.TickCount - input.Tick);
                    if (elapsed >= IdleThresholdMs && elapsed < int.MaxValue)
                    {
                        if (_idleInputTick != input.Tick)
                            idleSince = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() - elapsed;
                        _idleInputTick = input.Tick;
                    }
                    else
                    {
                        idleSince = null;
                        _idleInputTick = null;
                    }
                }
            }
            catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException) { }

            var next = new Snapshot(_locked, presenting, idleSince);
            if (next == _current) return;
            _current = next;
            Changed?.Invoke();
        }

        internal object CreateEvent() => new
        {
            type = "presence-state",
            state = Locked ? "locked" : Presenting ? "presenting" : _current.IdleSinceMs.HasValue ? "idle" : "active",
            idleSinceMs = _current.IdleSinceMs,
            locked = Locked,
            presenting = Presenting,
            timestampMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
        };

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            _started = false;
            if (_subscribed) SystemEvents.SessionSwitch -= OnSessionSwitch;
            _timer.Dispose();
        }
    }
}
