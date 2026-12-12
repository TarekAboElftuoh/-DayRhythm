using System;
using System.IO;
using System.Linq;
using System.Threading;
using System.Windows.Forms;

namespace DayRhythm
{
    internal static class Program
    {
        [STAThread]
        private static void Main(string[] args)
        {
            AppDomain.CurrentDomain.UnhandledException += (s, e) => WriteCrashLog("UnhandledException", e.ExceptionObject);
            Application.ThreadException += (s, e) => WriteCrashLog("ThreadException", e.Exception);
            Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);

            using (Mutex singleInstance = new Mutex(true, @"Global\DayRhythm_Windows_SingleInstance", out bool createdNew))
            {
                bool hasHandle = createdNew;
                if (!hasHandle)
                {
                    try
                    {
                        hasHandle = singleInstance.WaitOne(TimeSpan.FromSeconds(8));
                    }
                    catch (AbandonedMutexException)
                    {
                        hasHandle = true;
                    }
                }

                if (!hasHandle) return;

                try
                {
                    Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
                    Application.EnableVisualStyles();
                    Application.SetCompatibleTextRenderingDefault(false);

                    bool startHidden = args != null && args.Any(a => string.Equals(a, "--background", StringComparison.OrdinalIgnoreCase));
                    Application.Run(new MainForm(startHidden));
                }
                finally
                {
                    if (hasHandle)
                    {
                        try { singleInstance.ReleaseMutex(); } catch { }
                    }
                }
            }
        }

        private static void WriteCrashLog(string kind, object error)
        {
            try
            {
                string dir = null;
                try
                {
                    string localAppData = Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData);
                    if (!string.IsNullOrWhiteSpace(localAppData))
                    {
                        string candidate = Path.Combine(localAppData, "DayRhythm");
                        Directory.CreateDirectory(candidate);
                        dir = candidate;
                    }
                }
                catch { }

                dir ??= AppDomain.CurrentDomain.BaseDirectory;
                string logPath = Path.Combine(dir, "crash.log");
                File.AppendAllText(logPath, $"[{DateTime.UtcNow:O}] {kind}: {error}\n");
            }
            catch { }
        }
    }
}
