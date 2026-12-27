using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using Microsoft.Web.WebView2.Core;

namespace DayRhythm
{
    internal sealed partial class MainForm
    {
        // ProcessFailed(RenderProcessUnresponsive) repeats every ~15 s while hung, and also fires
        // for a briefly busy page. Recreate only after a sustained hang, never in a tight loop.
        private static readonly TimeSpan HangStreakGap = TimeSpan.FromSeconds(40);
        private static readonly TimeSpan HangRecreateAfter = TimeSpan.FromSeconds(45);
        private static readonly TimeSpan HangRecreateCooldown = TimeSpan.FromMinutes(2);

        private DateTime _hangStreakStartUtc;
        private DateTime _hangLastEventUtc;
        private DateTime _lastHangRecreateUtc = DateTime.MinValue;

        private bool ShouldRecreateHungRenderer()
        {
            DateTime now = DateTime.UtcNow;
            if (now - _hangLastEventUtc > HangStreakGap) _hangStreakStartUtc = now;
            _hangLastEventUtc = now;
            if (now - _hangStreakStartUtc < HangRecreateAfter) return false;
            if (now - _lastHangRecreateUtc < HangRecreateCooldown) return false;
            _lastHangRecreateUtc = now;
            _hangStreakStartUtc = now;
            return true;
        }

        // Hidden in tray: shrink WebView2 memory only. Scripts and alert timers keep running
        // (no TrySuspendAsync / IsVisible, which would pause timers).
        private void ApplyWebViewMemoryTarget()
        {
            if (_isQuitting || Disposing || IsDisposed) return;
            try
            {
                var core = _webView?.CoreWebView2;
                if (core == null) return;
                core.MemoryUsageTargetLevel = Visible
                    ? CoreWebView2MemoryUsageTargetLevel.Normal
                    : CoreWebView2MemoryUsageTargetLevel.Low;
            }
            catch (Exception ex) when (ex is InvalidOperationException or COMException or ObjectDisposedException)
            {
                Debug.WriteLine("[MainForm] Memory target change failed: " + ex.Message);
            }
        }
    }
}
