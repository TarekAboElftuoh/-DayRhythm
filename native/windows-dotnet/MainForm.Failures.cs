using System;
using System.Diagnostics;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;

namespace DayRhythm
{
    internal sealed partial class MainForm
    {
        private bool _released;
        private bool _webViewFailureReported;

        private void ReleaseOnExit()
        {
            if (_released) return;
            _released = true;
            _isQuitting = true;
            _bgServices.Dispose();
            DisposeWindowsInteractions();
            _screenShield.Dispose();
            CloseActiveScreenAlert();

            if (_capsuleForm != null)
            {
                _capsuleForm.Close();
                _capsuleForm.Dispose();
                _capsuleForm = null;
            }

            if (_trayIcon != null)
            {
                _trayIcon.Visible = false;
                _trayIcon.Dispose();
                _trayIcon = null;
            }
        }

        // All PC reminders live in the page, so a page that cannot start must not fail silently.
        private void ReportWebViewFailure(Exception error, int failures)
        {
            bool missing = error is WebView2RuntimeNotFoundException;
            if (_webViewFailureReported || (!missing && failures < 3)) return;
            _webViewFailureReported = true;
            Program.WriteCrashLog("webview", $"{error.GetType().Name} 0x{error.HResult:X8}");
            if (!missing)
            {
                ShowTrayBalloon("تعذر تشغيل إيقاع اليوم", "التنبيهات متوقفة على هذا الكمبيوتر. أعد تشغيل التطبيق.");
                return;
            }
            PostToUi(() =>
            {
                var answer = MessageBox.Show(
                    "مكوّن Microsoft WebView2 غير موجود، ولن تعمل التنبيهات بدونه. هل تريد فتح صفحة التنزيل؟",
                    "إيقاع اليوم", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button1,
                    MessageBoxOptions.RtlReading | MessageBoxOptions.RightAlign);
                if (answer != DialogResult.Yes) return;
                try
                {
                    Process.Start(new ProcessStartInfo("https://developer.microsoft.com/microsoft-edge/webview2/")
                        { UseShellExecute = true });
                }
                catch (Exception ex) { Debug.WriteLine("[MainForm] Could not open the download page: " + ex.Message); }
            });
        }
    }
}
