using System;
using System.Drawing;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace DayRhythm
{
    /// <summary>
    /// Keeps a no-activate window above fullscreen browser/video windows. Event-driven: a WinEvent
    /// foreground hook re-asserts HWND_TOPMOST (no polling). Must be created and disposed on the UI thread.
    /// </summary>
    internal sealed class TopmostGuard : IDisposable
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

        [DllImport("user32.dll")]
        private static extern IntPtr MonitorFromPoint(Point pt, uint flags);

        [DllImport("shcore.dll")]
        private static extern int GetDpiForMonitor(IntPtr monitor, int dpiType, out uint dpiX, out uint dpiY);

        private readonly Form _form;
        private readonly WinEventProc _callback;
        private IntPtr _hook;

        internal TopmostGuard(Form form)
        {
            _form = form;
            _callback = OnForeground;
            _hook = SetWinEventHook(EVENT_SYSTEM_FOREGROUND, EVENT_SYSTEM_FOREGROUND, IntPtr.Zero,
                _callback, 0, 0, WINEVENT_OUTOFCONTEXT);
        }

        private void OnForeground(IntPtr hook, uint eventType, IntPtr window, int objectId, int childId, uint threadId, uint timestamp)
        {
            if (hook == _hook) Assert(_form);
        }

        /// <summary>Re-asserts topmost without activating, moving, or resizing the window.</summary>
        internal static void Assert(Form form)
        {
            if (form == null || form.IsDisposed || form.Disposing || !form.IsHandleCreated || !form.Visible) return;
            SetWindowPos(form.Handle, HWND_TOPMOST, 0, 0, 0, 0, SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_SHOWWINDOW);
        }

        /// <summary>DPI scale of a monitor (150% = 1.5); the form may not be on it yet.</summary>
        internal static float ScaleOf(Screen screen)
        {
            try
            {
                IntPtr monitor = MonitorFromPoint(new Point(screen.Bounds.Left + 1, screen.Bounds.Top + 1), 2);
                if (GetDpiForMonitor(monitor, 0, out uint dpi, out _) == 0 && dpi > 0) return dpi / 96f;
            }
            catch { /* Fall back to 100% scaling. */ }
            return 1f;
        }

        public void Dispose()
        {
            IntPtr hook = _hook;
            _hook = IntPtr.Zero;
            if (hook != IntPtr.Zero) UnhookWinEvent(hook);
            GC.KeepAlive(_callback);
        }
    }
}
