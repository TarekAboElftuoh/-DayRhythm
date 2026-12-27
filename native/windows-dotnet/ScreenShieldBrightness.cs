using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Serialization;
using static DayRhythm.ScreenShieldMagnifier;

namespace DayRhythm
{
    internal sealed class ScreenShieldBrightness
    {
        private const uint GetDeviceInterfaceName = 1;
        private static readonly string SnapshotPath = Path.Combine(
            Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "DayRhythm", "shield-brightness.json");
        private enum Mode { Capture, Dim, Restore }

        [JsonObjectCreationHandling(JsonObjectCreationHandling.Populate)]
        private sealed class Snapshot
        {
            public Dictionary<string, uint> Ddc { get; } = new(StringComparer.OrdinalIgnoreCase);
            public Dictionary<string, byte> Wmi { get; } = new(StringComparer.OrdinalIgnoreCase);
        }

        private Snapshot _original;
        private readonly HashSet<string> _ddcChanged = new(StringComparer.OrdinalIgnoreCase);
        private readonly HashSet<string> _wmiChanged = new(StringComparer.OrdinalIgnoreCase);
        public bool HasChanges => _ddcChanged.Count > 0 || _wmiChanged.Count > 0 ||
            (_original == null && File.Exists(SnapshotPath));

        public bool Apply(int percent)
        {
            if (percent == 100)
            {
                Restore();
                return true;
            }

            if (_original == null && !TryNative(Capture)) return false;
            if (TryNative(() => VisitDdc(percent, Mode.Dim)))
            {
                if (_wmiChanged.Count > 0) TryNative(() => VisitWmi(100, Mode.Restore));
                return true;
            }
            return TryNative(() => VisitWmi(percent, Mode.Dim));
        }

        private bool Capture()
        {
            if (File.Exists(SnapshotPath)) return false;
            // Capture both backends before any write so fallback uses the same originals.
            _original = new Snapshot();
            string temporaryPath = SnapshotPath + ".tmp";
            bool saved = false;
            try
            {
                TryNative(() => VisitDdc(100, Mode.Capture));
                TryNative(() => VisitWmi(100, Mode.Capture));
                if (_original.Ddc.Count == 0 && _original.Wmi.Count == 0) return false;
                Directory.CreateDirectory(Path.GetDirectoryName(SnapshotPath));
                using (var stream = File.Create(temporaryPath))
                {
                    JsonSerializer.Serialize(stream, _original);
                    stream.Flush(flushToDisk: true);
                }
                File.Move(temporaryPath, SnapshotPath);
                saved = true;
                return true;
            }
            finally
            {
                if (!saved)
                {
                    _original = null;
                    TryNative(() => { File.Delete(temporaryPath); return true; });
                }
            }
        }

        public void Restore()
        {
            if (_original == null && (!File.Exists(SnapshotPath) || !TryNative(() =>
            {
                _original = JsonSerializer.Deserialize<Snapshot>(File.ReadAllText(SnapshotPath));
                if (_original == null) return false;
                _ddcChanged.UnionWith(_original.Ddc.Keys);
                _wmiChanged.UnionWith(_original.Wmi.Keys);
                return true;
            }))) return;

            if (_ddcChanged.Count > 0) TryNative(() => VisitDdc(100, Mode.Restore));
            if (_wmiChanged.Count > 0) TryNative(() => VisitWmi(100, Mode.Restore));
            if (!HasChanges && TryNative(() => { File.Delete(SnapshotPath); return true; })) _original = null;
        }

        private bool VisitDdc(int percent, Mode mode)
        {
            bool supported = false;
            bool enumerated = EnumDisplayMonitors(IntPtr.Zero, IntPtr.Zero, (monitor, _, _, _) =>
            {
                supported |= TryNative(() => VisitPhysicalMonitors(monitor, percent, mode));
                return true;
            }, IntPtr.Zero);
            return enumerated && supported;
        }

        private bool VisitPhysicalMonitors(IntPtr monitor, int percent, Mode mode)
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
                        supported |= UpdateDdc(device.DeviceId, physical[i].Handle, percent, mode);
                }
                return supported;
            }
            finally { DestroyPhysicalMonitors(count, physical); }
        }

        private bool UpdateDdc(string id, IntPtr handle, int percent, Mode mode)
        {
            bool saved = _original.Ddc.TryGetValue(id, out uint original);
            if (mode == Mode.Restore)
            {
                if (!_ddcChanged.Contains(id)) return false;
                bool unchanged = GetMonitorBrightness(handle, out _, out uint actual, out _) && actual == original;
                return (unchanged || SetMonitorBrightness(handle, original)) && _ddcChanged.Remove(id);
            }

            if (!GetMonitorBrightness(handle, out uint min, out uint current, out uint max) || min >= max)
                return false;
            if (mode == Mode.Capture) return _original.Ddc.TryAdd(id, current);
            if (!saved) return false;
            uint target = Math.Min(original, min + (uint)Math.Round((max - min) * (percent / 100d)));
            if (current == target) return true;
            if (!SetMonitorBrightness(handle, target)) return false;
            _ddcChanged.Add(id);
            return true;
        }

        private bool VisitWmi(int percent, Mode mode)
        {
            Type locatorType = Type.GetTypeFromProgID("WbemScripting.SWbemLocator");
            if (locatorType == null) return false;
            dynamic locator = Activator.CreateInstance(locatorType);
            dynamic service = locator.ConnectServer(".", @"root\wmi");
            bool restore = mode == Mode.Restore;
            var current = mode == Mode.Capture ? _original.Wmi : new Dictionary<string, byte>(StringComparer.OrdinalIgnoreCase);
            TryNative(() =>
            {
                foreach (dynamic monitor in service.ExecQuery("SELECT * FROM WmiMonitorBrightness WHERE Active = TRUE"))
                {
                    string id = monitor.Properties_.Item("InstanceName").Value;
                    byte brightness = Convert.ToByte(monitor.Properties_.Item("CurrentBrightness").Value);
                    current[id] = brightness;
                    if (restore && _original.Wmi.TryGetValue(id, out byte original) && brightness == original)
                        _wmiChanged.Remove(id);
                }
                return true;
            });
            if (mode == Mode.Capture) return current.Count > 0;

            bool supported = false;
            foreach (dynamic monitor in service.ExecQuery("SELECT * FROM WmiMonitorBrightnessMethods WHERE Active = TRUE"))
            {
                string id = monitor.Properties_.Item("InstanceName").Value;
                if (!_original.Wmi.TryGetValue(id, out byte original) || (restore && !_wmiChanged.Contains(id))) continue;
                bool hasCurrent = current.TryGetValue(id, out byte brightness);
                if (!restore && !hasCurrent) continue;
                byte target = restore ? original : (byte)Math.Min(original, percent);
                if (hasCurrent && brightness == target)
                {
                    supported = true;
                    continue;
                }

                dynamic input = monitor.Methods_.Item("WmiSetBrightness").InParameters.SpawnInstance_();
                input.Properties_.Item("Timeout").Value = 0;
                input.Properties_.Item("Brightness").Value = target;
                bool newlyChanged = !restore && _wmiChanged.Add(id);
                dynamic output = monitor.ExecMethod_("WmiSetBrightness", input);
                if (Convert.ToUInt32(output.Properties_.Item("ReturnValue").Value) != 0)
                {
                    if (newlyChanged) _wmiChanged.Remove(id);
                    continue;
                }
                supported = true;
                if (restore) _wmiChanged.Remove(id);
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
