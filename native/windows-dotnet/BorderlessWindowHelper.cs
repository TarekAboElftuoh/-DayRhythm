using System;
using System.Runtime.InteropServices;
using System.Windows.Forms;

namespace DayRhythm
{
    internal static class BorderlessWindowHelper
    {
        internal const int ResizeBorder = 6;

        private const int WM_NCCALCSIZE = 0x0083;
        private const int WM_NCHITTEST = 0x0084;
        private const int WM_NCLBUTTONDOWN = 0x00A1;
        private const int HTCLIENT = 1, HTCAPTION = 2;
        private const int HTLEFT = 10, HTRIGHT = 11, HTTOP = 12, HTTOPLEFT = 13, HTTOPRIGHT = 14;
        private const int HTBOTTOM = 15, HTBOTTOMLEFT = 16, HTBOTTOMRIGHT = 17;
        private const int SM_CXSIZEFRAME = 32, SM_CYSIZEFRAME = 33, SM_CXPADDEDBORDER = 92;
        private const uint SWP_FRAMECHANGED = 0x0020, SWP_NOACTIVATE = 0x0010;
        private const uint SWP_NOZORDER = 0x0004, SWP_NOMOVE = 0x0002, SWP_NOSIZE = 0x0001;
        private const int DWMWA_USE_IMMERSIVE_DARK_MODE = 20;
        private const int DWMWA_WINDOW_CORNER_PREFERENCE = 33, DWMWCP_ROUND = 2;
        private const int DWMWA_BORDER_COLOR = 34, DWMWA_CAPTION_COLOR = 35, DWMWA_TEXT_COLOR = 36;
        private const int ObsidianBorder = 0x00241B14; // #141B24 in COLORREF order.

        internal static void ApplyBorderlessFrame(IntPtr hwnd)
        {
            SetDwmAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, 1);
            SetDwmAttribute(hwnd, DWMWA_WINDOW_CORNER_PREFERENCE, DWMWCP_ROUND);
            SetDwmAttribute(hwnd, DWMWA_BORDER_COLOR, ObsidianBorder);
            var margins = new Margins { Left = 1, Right = 1, Top = 1, Bottom = 1 };
            DwmExtendFrameIntoClientArea(hwnd, ref margins);
            SetWindowPos(hwnd, IntPtr.Zero, 0, 0, 0, 0,
                SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_NOZORDER | SWP_NOMOVE | SWP_NOSIZE);
        }

        internal static void ApplyDarkObsidianTitleBar(IntPtr hwnd)
        {
            SetDwmAttribute(hwnd, DWMWA_USE_IMMERSIVE_DARK_MODE, 1);
            SetDwmAttribute(hwnd, DWMWA_CAPTION_COLOR, 0x000F0A07);
            SetDwmAttribute(hwnd, DWMWA_TEXT_COLOR, 0x00F5F4F4);
            SetDwmAttribute(hwnd, DWMWA_BORDER_COLOR, ObsidianBorder);
        }

        private static void SetDwmAttribute(IntPtr hwnd, int attribute, int value) =>
            DwmSetWindowAttribute(hwnd, attribute, ref value, sizeof(int));

        internal static bool TryHandleMessage(ref Message message)
        {
            switch (message.Msg)
            {
                case WM_NCCALCSIZE when message.WParam != IntPtr.Zero && !IsIconic(message.HWnd):
                    if (IsZoomed(message.HWnd)) InsetMaximizedClientArea(message.HWnd, message.LParam);
                    message.Result = IntPtr.Zero;
                    return true;
                case WM_NCHITTEST when !IsIconic(message.HWnd):
                    message.Result = new IntPtr(HitTest(message.HWnd, message.LParam));
                    return true;
                default:
                    return false;
            }
        }

        private static void InsetMaximizedClientArea(IntPtr hwnd, IntPtr ncCalcSizeParams)
        {
            uint dpi = GetDpiForWindow(hwnd);
            int padding = FrameMetric(SM_CXPADDEDBORDER, dpi);
            int frameX = FrameMetric(SM_CXSIZEFRAME, dpi) + padding;
            int frameY = FrameMetric(SM_CYSIZEFRAME, dpi) + padding;
            // The first RECT is the proposed client area. Windows maximizes the outer frame past it.
            var rect = Marshal.PtrToStructure<Rect>(ncCalcSizeParams);
            rect.Left += frameX;
            rect.Right -= frameX;
            rect.Top += frameY;
            rect.Bottom -= frameY;
            Marshal.StructureToPtr(rect, ncCalcSizeParams, false);
        }

        private static int FrameMetric(int index, uint dpi) =>
            dpi == 0 ? GetSystemMetrics(index) : GetSystemMetricsForDpi(index, dpi);

        private static int HitTest(IntPtr hwnd, IntPtr lParam)
        {
            if (IsZoomed(hwnd) || !GetWindowRect(hwnd, out var rect)) return HTCLIENT;

            long point = lParam.ToInt64();
            int x = unchecked((short)point);
            int y = unchecked((short)(point >> 16));
            bool left = x < rect.Left + ResizeBorder;
            bool right = x >= rect.Right - ResizeBorder;
            if (y < rect.Top + ResizeBorder) return left ? HTTOPLEFT : right ? HTTOPRIGHT : HTTOP;
            if (y >= rect.Bottom - ResizeBorder) return left ? HTBOTTOMLEFT : right ? HTBOTTOMRIGHT : HTBOTTOM;
            return left ? HTLEFT : right ? HTRIGHT : HTCLIENT;
        }

        internal static void StartDrag(IntPtr hwnd)
        {
            ReleaseCapture();
            SendMessage(hwnd, WM_NCLBUTTONDOWN, new IntPtr(HTCAPTION), IntPtr.Zero);
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct Rect
        {
            public int Left, Top, Right, Bottom;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct Margins
        {
            public int Left, Right, Top, Bottom;
        }

        [DllImport("dwmapi.dll")]
        private static extern int DwmSetWindowAttribute(IntPtr hwnd, int attribute, ref int value, int size);

        [DllImport("dwmapi.dll")]
        private static extern int DwmExtendFrameIntoClientArea(IntPtr hwnd, ref Margins margins);

        [DllImport("user32.dll")]
        private static extern bool SetWindowPos(IntPtr hwnd, IntPtr insertAfter, int x, int y, int cx, int cy, uint flags);

        [DllImport("user32.dll")]
        private static extern bool IsIconic(IntPtr hwnd);

        [DllImport("user32.dll")]
        private static extern bool IsZoomed(IntPtr hwnd);

        [DllImport("user32.dll")]
        private static extern bool GetWindowRect(IntPtr hwnd, out Rect rect);

        [DllImport("user32.dll")]
        private static extern int GetSystemMetrics(int index);

        [DllImport("user32.dll")]
        private static extern int GetSystemMetricsForDpi(int index, uint dpi);

        [DllImport("user32.dll")]
        private static extern uint GetDpiForWindow(IntPtr hwnd);

        [DllImport("user32.dll")]
        private static extern bool ReleaseCapture();

        [DllImport("user32.dll", EntryPoint = "SendMessageW")]
        private static extern IntPtr SendMessage(IntPtr hwnd, int message, IntPtr wParam, IntPtr lParam);
    }
}
