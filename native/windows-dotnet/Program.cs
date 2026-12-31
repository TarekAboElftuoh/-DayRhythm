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

            using var wake = new EventWaitHandle(false, EventResetMode.AutoReset, @"Local\DayRhythm_Windows_Activate");
            using var singleInstance = new Mutex(false, @"Local\DayRhythm_Windows_SingleInstance");
            bool ownsMutex;
            try { ownsMutex = singleInstance.WaitOne(0); }
            catch (AbandonedMutexException) { ownsMutex = true; }
            if (!ownsMutex)
            {
                wake.Set();
                return;
            }

            try
            {
                Application.SetHighDpiMode(HighDpiMode.PerMonitorV2);
                Application.EnableVisualStyles();
                Application.SetCompatibleTextRenderingDefault(false);

                bool startHidden = args != null && args.Any(a => string.Equals(a, "--background", StringComparison.OrdinalIgnoreCase));
                using var form = new MainForm(startHidden);
                RegisteredWaitHandle activation = null;
                form.Load += (_, _) => activation = ThreadPool.RegisterWaitForSingleObject(
                    wake, (_, _) => form.ActivateExistingInstance(), null, Timeout.Infinite, executeOnlyOnce: false);
                try { Application.Run(form); }
                finally { activation?.Unregister(null); }
            }
            finally { singleInstance.ReleaseMutex(); }
        }

        internal static void WriteCrashLog(string kind, object error)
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
                SafeLog.Append(logPath, $"[{DateTime.UtcNow:O}] {kind}: {SafeLog.Describe(error)}\n");
            }
            catch { }
        }
    }
}
