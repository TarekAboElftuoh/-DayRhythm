using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json;

namespace DayRhythm
{
    internal sealed class GlobalHotkeyService : IDisposable
    {
        internal const string DefaultCapture = "Ctrl+Shift+Space";
        private const int FirstId = 100;
        private const uint NoRepeat = 0x4000;
        private const int AlreadyRegistered = 1409;
        private static readonly string[] Slots = { "capture", "water", "focus", "shieldSnooze" };

        private readonly Hotkey[] _registered = new Hotkey[Slots.Length];
        private IntPtr _window;
        private record struct Hotkey(uint Modifiers, uint Key);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool RegisterHotKey(IntPtr window, int id, uint modifiers, uint key);

        [DllImport("user32.dll", SetLastError = true)]
        private static extern bool UnregisterHotKey(IntPtr window, int id);

        internal object Apply(IntPtr window, string[] combos, bool persist, Action<string[]> save)
        {
            var parsed = new Hotkey[Slots.Length];
            var valid = new bool[Slots.Length];
            for (int i = 0; i < Slots.Length; i++)
                valid[i] = (i != 0 && combos[i] == "") || TryParse(combos[i], out parsed[i]);

            bool allValid = Array.TrueForAll(valid, value => value);
            if (allValid)
            {
                Dispose();
                _window = window;
            }

            var entries = new object[Slots.Length];
            for (int i = 0; i < Slots.Length; i++)
            {
                string slot = Slots[i];
                string combo = combos[i];
                if (!valid[i])
                {
                    entries[i] = new { slot, combo, status = "unassigned", holder = "اختصار غير صالح" };
                }
                else if (!allValid)
                {
                    entries[i] = new { slot, combo, status = _registered[i] == parsed[i] && parsed[i].Key != 0 ? "registered" : "unassigned" };
                }
                else if (combo == "")
                {
                    entries[i] = new { slot, combo, status = "unassigned" };
                }
                else if (parsed[i].Key == 0x7B)
                {
                    // Windows reserves F12 for the debugger regardless of modifiers.
                    entries[i] = new { slot, combo, status = "already_in_use", holder = "Windows" };
                }
                else if (RegisterHotKey(window, FirstId + i, parsed[i].Modifiers | NoRepeat, parsed[i].Key))
                {
                    _registered[i] = parsed[i];
                    entries[i] = new { slot, combo, status = "registered" };
                }
                else
                {
                    int error = Marshal.GetLastWin32Error();
                    bool conflict = error == AlreadyRegistered || Array.IndexOf(_registered, parsed[i]) >= 0;
                    Debug.WriteLine($"[Hotkeys] RegisterHotKey({slot}) failed with Win32 error {error}");
                    entries[i] = new
                    {
                        slot, combo, status = conflict ? "already_in_use" : "unassigned",
                        holder = conflict ? null : "تعذّر تسجيل الاختصار في Windows",
                    };
                }
            }
            if (persist && allValid) save(combos);
            return new { type = "hotkey-status", entries, updatedAtMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() };
        }

        internal static bool TryReadConfig(JsonElement config, out string[] combos)
        {
            combos = new string[Slots.Length];
            if (config.ValueKind != JsonValueKind.Object) return false;
            for (int i = 0; i < Slots.Length; i++)
            {
                if (!config.TryGetProperty(Slots[i], out var value))
                {
                    if (i == 0) return false;
                    combos[i] = "";
                    continue;
                }
                if (value.ValueKind != JsonValueKind.String) return false;
                var combo = value.GetString();
                if (combo.Length > 48) return false;
                combos[i] = combo.Trim();
            }
            return true;
        }

        private static bool TryParse(string combo, out Hotkey hotkey)
        {
            hotkey = default;
            if (combo.Length > 48) return false;
            string[] parts = combo.ToUpperInvariant().Split('+', StringSplitOptions.TrimEntries);
            if (parts.Length is < 2 or > 4) return false;
            uint modifiers = 0;
            for (int i = 0; i < parts.Length - 1; i++)
            {
                uint bit = parts[i] switch { "ALT" => 1u, "CTRL" or "CONTROL" => 2u, "SHIFT" => 4u, _ => 0u };
                if (bit == 0 || (modifiers & bit) != 0) return false;
                modifiers |= bit;
            }

            // Require a command modifier so normal typing keeps working everywhere.
            if ((modifiers & 3u) == 0) return false;
            string name = parts[^1];
            uint key = name == "SPACE" ? 0x20u : 0u;
            if (name.Length == 1 && name[0] is (>= 'A' and <= 'Z') or (>= '0' and <= '9'))
                key = name[0];
            if (name.Length is 2 or 3 && name[0] == 'F' && uint.TryParse(name.AsSpan(1), out var function)
                && function is >= 1 and <= 24 && name == $"F{function}")
                key = 0x6F + function;
            hotkey = new(modifiers, key);
            return key != 0;
        }

        internal string GetAction(int id, long chord)
        {
            int index = id - FirstId;
            if ((uint)index >= Slots.Length) return null;
            Hotkey key = _registered[index];
            // A queued WM_HOTKEY can outlive a settings change.
            return key.Key != 0 && key.Key == (uint)(chord >> 16) && key.Modifiers == (chord & 15)
                ? Slots[index] : null;
        }

        public void Dispose()
        {
            for (int i = 0; i < Slots.Length; i++)
            {
                if (_registered[i].Key != 0 && !UnregisterHotKey(_window, FirstId + i))
                    Debug.WriteLine("[Hotkeys] UnregisterHotKey failed: " + Marshal.GetLastWin32Error());
            }
            Array.Clear(_registered);
            _window = IntPtr.Zero;
        }
    }
}
