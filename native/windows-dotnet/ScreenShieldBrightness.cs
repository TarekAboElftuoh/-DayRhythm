using System;
using System.Collections.Generic;
using System.IO;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Text.Json.Serialization;
using static DayRhythm.ScreenShieldMagnifier;

namespace DayRhythm
{
    internal sealed partial class ScreenShieldBrightness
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
        private int _monitors, _ddcDimmed, _wmiDimmed; // counted on each dim pass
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
            _monitors = _ddcDimmed = _wmiDimmed = 0;
            TryNative(() => VisitDdc(percent, Mode.Dim));
            if (_monitors > 0 && _ddcDimmed == _monitors)
            {
                if (_wmiChanged.Count > 0) TryNative(() => VisitWmi(100, Mode.Restore));
                return true;
            }
            TryNative(() => VisitWmi(percent, Mode.Dim));
            // False when any connected monitor was left bright, so the software dim covers it.
            return _ddcDimmed + _wmiDimmed >= Math.Max(_monitors, 1);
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
                SaveSnapshot();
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

        private void SaveSnapshot()
        {
            string temporaryPath = SnapshotPath + ".tmp";
            using (var stream = File.Create(temporaryPath))
            {
                JsonSerializer.Serialize(stream, _original);
                stream.Flush(flushToDisk: true);
            }
            File.Move(temporaryPath, SnapshotPath, overwrite: true);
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
                    if (mode == Mode.Dim) _monitors++;
                    var device = new DisplayDevice { Size = (uint)Marshal.SizeOf<DisplayDevice>() };
                    if (EnumDisplayDevices(info.DeviceName, i, ref device, GetDeviceInterfaceName) &&
                        !string.IsNullOrEmpty(device.DeviceId))
                    {
                        bool updated = UpdateDdc(device.DeviceId, physical[i].Handle, percent, mode);
                        if (updated && mode == Mode.Dim) _ddcDimmed++;
                        supported |= updated;
                    }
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
            if (!saved)
            {
                // Plugged in after the first capture: remember its own brightness before dimming it.
                original = current;
                _original.Ddc[id] = current;
                SaveSnapshot();
            }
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
                    if (!restore) _wmiDimmed++;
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
                else _wmiDimmed++;
            }
            return supported;
        }
    }
}
