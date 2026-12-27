using System;
using System.Drawing;
using System.Runtime.InteropServices;

namespace DayRhythm
{
    internal sealed partial class MainForm
    {
        private string _activeTheme = "amoled";

        private static string NormalizeTheme(string theme) =>
            string.Equals(theme, "sun", StringComparison.OrdinalIgnoreCase) ? "sun" : "amoled";

        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

        private void ApplyFrameTheme()
        {
            const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
            int dark = _activeTheme == "sun" ? 0 : 1;
            BackColor = dark == 0 ? Color.FromArgb(243, 241, 236) : Color.Black;
            if (IsHandleCreated && DwmSetWindowAttribute(Handle, DWMWA_USE_IMMERSIVE_DARK_MODE, ref dark, sizeof(int)) < 0)
                DwmSetWindowAttribute(Handle, 19, ref dark, sizeof(int)); // Earlier Windows 10 builds.
        }

        private void SyncFrameTheme(string nextTheme)
        {
            _activeTheme = NormalizeTheme(nextTheme);
            ApplyFrameTheme();
            _activeScreenAlert?.ApplyTheme(_activeTheme);
            ApplyNativeColorScheme();
            if (_settings.FrameTheme == _activeTheme) return;
            _settings.FrameTheme = _activeTheme;
            AppConfig.SaveSettings(_settings);
        }
    }
}
