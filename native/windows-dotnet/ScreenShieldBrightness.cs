using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;
using static DayRhythm.ScreenShieldMagnifier;

namespace DayRhythm
{
    internal sealed class ScreenShieldBrightness
    {
        private const uint GetDeviceInterfaceName = 1;
        private readonly Dictionary<string, uint> _ddcOriginal = new(StringComparer.OrdinalIgnoreCase);
        private readonly Dictionary<string, byte> _wmiOriginal = new(StringComparer.OrdinalIgnoreCase);
        public bool HasChanges => _ddcOriginal.Count > 0 || _wmiOriginal.Count > 0;

        public bool Apply(int percent)
        {
            if (percent == 100)
            {
                Reset();
                return true;
            }

            if (TryNative(() => VisitDdc(percent, restore: false)))
            {
                if (_wmiOriginal.Count > 0) TryNative(() => VisitWmi(100, restore: true));
                return true;
            }
            return TryNative(() => VisitWmi(percent, restore: false));
        }

        public void Reset()
        {
            if (_ddcOriginal.Count > 0) TryNative(() => VisitDdc(100, restore: true));
            if (_wmiOriginal.Count > 0) TryNative(() => VisitWmi(100, restore: true));
        }

        private bool VisitDdc(int percent, bool restore)
        {
            bool supported = false;
            bool enumerated = EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (monitor, _, _, _) =>
            {
                supported |= TryNative(() => VisitPhysicalMonitors(monitor, percent, restore));
                return true;
            }, IntPtr.Zero);
            return enumerated && supported;
        }

        private bool VisitPhysicalMonitors(IntPtr monitor, int percent, bool restore)
        {
            var info = new MonitorInfo { Size = (uint)Marshal.SizeOf<MonitorInfo>() };
            if (!GetMonitorInfo(monitor, ref info) ||
                !GetNumberOfPhysicalMonitorsFromHMONITOR(monitor, out uint count) || count == 0)
                return false;

            var physical = new PhysicalMonitor[count];
            if (!GetPhysicalMonitorsFromHMONITOR(monitor, count, physical)) return false;
            try
            {
                bool supported = false;
                for (uint i = 0; i < count; i++)
                {
                    var device = new DisplayDevice { Size = (uint)Marshal.SizeOf<DisplayDevice>() };
                    if (EnumDisplayDevices(info.DeviceName, i, ref device, GetDeviceInterfaceName) &&
                        !string.IsNullOrEmpty(device.DeviceId))
                        supported |= UpdateDdc(device.DeviceId, physical[i].Handle, percent, restore);
                }
                return supported;
            }
            finally { DestroyPhysicalMonitors(count, physical); }
        }

        private bool UpdateDdc(string id, IntPtr handle, int percent, bool restore)
        {
            bool saved = _ddcOriginal.TryGetValue(id, out uint original);
            if (restore)
            {
                if (!saved || !SetMonitorBrightness(handle, original)) return false;
                _ddcOriginal.Remove(id);
                return true;
            }

            if (!GetMonitorBrightness(handle, out uint min, out uint current, out uint max) || min >= max)
                return false;
            if (!saved) original = current;
            uint target = Math.Min(original, min + (uint)Math.Round((max - min) * (percent / 100d)));
            if (current == target) return true;
            if (!SetMonitorBrightness(handle, target)) return false;
            _ddcOriginal.TryAdd(id, original);
            return true;
        }

        private bool VisitWmi(int percent, bool restore)
        {
            Type locatorType = Type.GetTypeFromProgID("WbemScripting.SWbemLocator");
            if (locatorType == null) return false;
            dynamic locator = Activator.CreateInstance(locatorType);
            dynamic service = locator.ConnectServer(".", @"root\wmi");
            var current = new Dictionary<string, byte>(StringComparer.OrdinalIgnoreCase);
            if (!restore)
            {
                foreach (dynamic monitor in service.ExecQuery("SELECT * FROM WmiMonitorBrightness WHERE Active = TRUE"))
                {
                    string id = monitor.Properties_.Item("InstanceName").Value;
                    current[id] = Convert.ToByte(monitor.Properties_.Item("CurrentBrightness").Value);
                }
            }

            bool supported = false;
            foreach (dynamic monitor in service.ExecQuery("SELECT * FROM WmiMonitorBrightnessMethods WHERE Active = TRUE"))
            {
                string id = monitor.Properties_.Item("InstanceName").Value;
                bool saved = _wmiOriginal.TryGetValue(id, out byte original);
                if (restore && !saved) continue;
                byte brightness = original;
                if (!restore && !current.TryGetValue(id, out brightness)) continue;
                if (!saved) original = brightness;
                byte target = restore ? original : (byte)Math.Min(original, percent);
                if (!restore && brightness == target)
                {
                    supported = true;
                    continue;
                }

                dynamic input = monitor.Methods_.Item("WmiSetBrightness").InParameters.SpawnInstance_();
                input.Properties_.Item("Timeout").Value = 0;
                input.Properties_.Item("Brightness").Value = target;
                dynamic output = monitor.ExecMethod_("WmiSetBrightness", input);
                if (Convert.ToUInt32(output.Properties_.Item("ReturnValue").Value) != 0) continue;
                supported = true;
                if (restore) _wmiOriginal.Remove(id);
                else _wmiOriginal.TryAdd(id, original);
            }
            return supported;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct PhysicalMonitor
        {
            public IntPtr Handle;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Description;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct MonitorInfo
        {
            public uint Size;
            public int Left, Top, Right, Bottom, WorkLeft, WorkTop, WorkRight, WorkBottom;
            public uint Flags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string DeviceName;
        }

        [StructLayout(LayoutKind.Sequential, CharSet = CharSet.Unicode)]
        private struct DisplayDevice
        {
            public uint Size;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string Name;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Description;
            public uint Flags;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string DeviceId;
            [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 128)] public string Key;
        }

        private delegate bool MonitorCallback(IntPtr monitor, IntPtr dc, IntPtr rect, IntPtr data);
        [DllImport("user32.dll")] private static extern bool EnumDisplayMonitors(
            IntPtr dc, IntPtr clip, MonitorCallback callback, IntPtr data);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern bool GetMonitorInfo(IntPtr monitor, ref MonitorInfo info);
        [DllImport("user32.dll", CharSet = CharSet.Unicode)]
        private static extern bool EnumDisplayDevices(string device, uint index, ref DisplayDevice info, uint flags);
        [DllImport("dxva2.dll")]
        private static extern bool GetNumberOfPhysicalMonitorsFromHMONITOR(IntPtr monitor, out uint count);
        [DllImport("dxva2.dll")]
        private static extern bool GetPhysicalMonitorsFromHMONITOR(IntPtr monitor, uint count, [Out] PhysicalMonitor[] physical);
        [DllImport("dxva2.dll")] private static extern bool DestroyPhysicalMonitors(uint count, [In] PhysicalMonitor[] physical);
        [DllImport("dxva2.dll")]
        private static extern bool GetMonitorBrightness(IntPtr handle, out uint min, out uint current, out uint max);
        [DllImport("dxva2.dll")] private static extern bool SetMonitorBrightness(IntPtr handle, uint brightness);
    }
}
