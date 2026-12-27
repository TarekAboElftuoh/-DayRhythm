using System;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace DayRhythm
{
    internal sealed class ScreenShieldMagnifier : IDisposable
    {
        private const uint OnlyActivePaths = 2;
        private const int InsufficientBuffer = 122;
        private const uint AdvancedColorInfo = 9;
        private const uint AdvancedColorInfo2 = 15;
        private const uint AdvancedColorActive = 1 << 1;
        private const uint WideColorEnforced = 1 << 2;
        private const uint HdrColorMode = 2;
        private static readonly float[] Identity = BuildColorMatrix(6500, 1f, false);
        private bool _initialized;
        private bool _hasEffect;

        public bool HdrBypassed { get; private set; }

        public bool? IsHdrOrAdvancedColorEnabled()
        {
            bool? state = null;
            TryNative(() => { state = QueryColorState(); return true; });
            return state;
        }

        public bool Apply(int kelvin, float dimScale, bool grayscale)
        {
            bool? advancedColor = IsHdrOrAdvancedColorEnabled();
            HdrBypassed = advancedColor == true;
            if (advancedColor != false)
            {
                // Uninitializing removes our previous SDR effect without writing a matrix in HDR.
                Uninitialize();
                return false;
            }
            if (kelvin == 6500 && dimScale == 1f && !grayscale)
            {
                Reset();
                return false;
            }

            if (!_initialized) _initialized = TryNative(MagInitialize);
            if (!_initialized || !SetEffect(BuildColorMatrix(kelvin, dimScale, grayscale))) return false;
            _hasEffect = true;
            return true;
        }

        public void Reset()
        {
            HdrBypassed = false;
            if (!_hasEffect) return;
            if (IsHdrOrAdvancedColorEnabled() == false && SetEffect(Identity)) _hasEffect = false;
            else Uninitialize();
        }

        public void Dispose()
        {
            Reset();
            Uninitialize();
        }

        private void Uninitialize()
        {
            if (!_initialized || !TryNative(MagUninitialize)) return;
            _initialized = false;
            _hasEffect = false;
        }

        private static bool SetEffect(float[] matrix) =>
            TryNative(() => MagSetFullscreenColorEffect(new MagColorEffect { Matrix = matrix }));

        internal static float[] BuildColorMatrix(int kelvin, float dimScale, bool grayscale)
        {
            float dim = Math.Clamp(dimScale, 0.35f, 1f);
            double temp = Math.Clamp(kelvin, 1000, 6500) / 100d;
            float red = dim;
            // Tanner Helland approximation for the 1000–6500 K range.
            float green = kelvin >= 6500 ? dim : Channel(99.4708025861 * Math.Log(temp) - 161.1195681661) * dim;
            float blue = kelvin >= 6500 ? dim : temp <= 19d ? 0f :
                Channel(138.5177312231 * Math.Log(temp - 10d) - 305.0447927307) * dim;
            blue = Math.Max(blue, 0.15f * dim);

            return grayscale
                ? new[] {
                    0.2126f * red, 0.2126f * green, 0.2126f * blue, 0f, 0f,
                    0.7152f * red, 0.7152f * green, 0.7152f * blue, 0f, 0f,
                    0.0722f * red, 0.0722f * green, 0.0722f * blue, 0f, 0f,
                    0f, 0f, 0f, 1f, 0f,
                    0f, 0f, 0f, 0f, 1f }
                : new[] {
                    red, 0f, 0f, 0f, 0f,
                    0f, green, 0f, 0f, 0f,
                    0f, 0f, blue, 0f, 0f,
                    0f, 0f, 0f, 1f, 0f,
                    0f, 0f, 0f, 0f, 1f };
        }

        private static float Channel(double value) => (float)(Math.Clamp(value, 0d, 255d) / 255d);

        private static bool? QueryColorState()
        {
            for (int attempt = 0; attempt < 3; attempt++)
            {
                if (GetDisplayConfigBufferSizes(OnlyActivePaths, out uint pathCount, out uint modeCount) != 0)
                    break;
                var paths = new DisplayPath[pathCount];
                var modes = new DisplayMode[modeCount];
                int result = QueryDisplayConfig(OnlyActivePaths, ref pathCount, paths, ref modeCount, modes, IntPtr.Zero);
                if (result == InsufficientBuffer) continue;
                if (result != 0 || pathCount == 0) break;

                bool unknown = false;
                for (int i = 0; i < pathCount; i++)
                {
                    var target = paths[i].Target;
                    var info = new AdvancedColor
                    {
                        Type = AdvancedColorInfo2, Size = (uint)Marshal.SizeOf<AdvancedColor>(),
                        Adapter = target.Adapter, Id = target.Id
                    };
                    if (DisplayConfigGetDeviceInfo(ref info) == 0)
                    {
                        if (info.ActiveColorMode == HdrColorMode)
                            return true;
                        continue;
                    }

                    info.Type = AdvancedColorInfo;
                    info.Size -= sizeof(uint); // The legacy struct ends at BitsPerColorChannel.
                    if (DisplayConfigGetDeviceInfo(ref info) != 0) unknown = true;
                    else if ((info.Flags & (AdvancedColorActive | WideColorEnforced)) != 0)
                        return true;
                }
                return unknown ? null : false;
            }
            return null;
        }

        internal static bool TryNative(Func<bool> call)
        {
            try { return call(); }
            catch (Exception ex)
            {
                Debug.WriteLine("[ScreenShield] " + ex.Message);
                return false;
            }
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct MagColorEffect
        {
            [MarshalAs(UnmanagedType.ByValArray, SizeConst = 25)] public float[] Matrix;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct Luid { public uint Low; public int High; }

        [StructLayout(LayoutKind.Sequential)]
        private struct PathSource { public Luid Adapter; public uint Id, ModeIndex, StatusFlags; }

        [StructLayout(LayoutKind.Sequential)]
        private struct PathTarget
        {
            public Luid Adapter;
            public uint Id, ModeIndex, OutputTechnology, Rotation, Scaling;
            public uint RefreshNumerator, RefreshDenominator, ScanLineOrdering, TargetAvailable, StatusFlags;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct DisplayPath { public PathSource Source; public PathTarget Target; public uint Flags; }

        // DISPLAYCONFIG_MODE_INFO is an opaque output buffer here, with an 8-byte-aligned union.
        [StructLayout(LayoutKind.Explicit, Size = 64)]
        private struct DisplayMode { [FieldOffset(16)] public ulong UnionAlignment; }

        [StructLayout(LayoutKind.Sequential)]
        private struct AdvancedColor
        {
            public uint Type, Size;
            public Luid Adapter;
            public uint Id, Flags, ColorEncoding, BitsPerColorChannel, ActiveColorMode;
        }

        [DllImport("Magnification.dll")] private static extern bool MagInitialize();
        [DllImport("Magnification.dll")] private static extern bool MagUninitialize();
        [DllImport("Magnification.dll")] private static extern bool MagSetFullscreenColorEffect(in MagColorEffect effect);
        [DllImport("user32.dll")]
        private static extern int GetDisplayConfigBufferSizes(uint flags, out uint paths, out uint modes);
        [DllImport("user32.dll")]
        private static extern int QueryDisplayConfig(uint flags, ref uint pathCount, [Out] DisplayPath[] paths,
            ref uint modeCount, [Out] DisplayMode[] modes, IntPtr topology);
        [DllImport("user32.dll")]
        private static extern int DisplayConfigGetDeviceInfo(ref AdvancedColor info);
    }
}
