using System;
using System.Diagnostics;
using System.Runtime.InteropServices;

namespace DayRhythm.Ai
{
    /// <summary>
    /// Lightweight 16 kHz mono 16-bit PCM microphone capture over WinMM (winmm.dll).
    /// Zero external dependencies and synchronous 0s teardown on Stop/Dispose.
    /// </summary>
    internal sealed class WinMmMicCapture : IDisposable
    {
        internal const int SampleRate = 16_000;
        internal const int FrameSamples = 512; // 32 ms at 16 kHz (Silero VAD native frame)
        private const int BufferCount = 4;
        private const int BufferBytes = FrameSamples * sizeof(short);
        private const uint WaveMapper = 0xFFFFFFFF;
        private const uint CallbackFunction = 0x00030000;
        private const uint WimData = 0x3C0;
        private const ushort WaveFormatPcm = 1;

        private readonly object _sync = new object();
        private readonly Action<float[]> _onFrame;
        private WaveInProc _callback;
        private IntPtr _hWaveIn = IntPtr.Zero;
        private GCHandle[] _bufferHandles;
        private GCHandle[] _headerHandles;
        private byte[][] _buffers;
        private WaveHdr[] _headers;
        private volatile bool _running;
        private bool _disposed;

        internal bool IsRunning => _running;

        internal WinMmMicCapture(Action<float[]> onFrame)
        {
            _onFrame = onFrame ?? throw new ArgumentNullException(nameof(onFrame));
        }

        internal bool Start()
        {
            lock (_sync)
            {
                if (_disposed || _running) return _running;
                try
                {
                    var fmt = new WaveFormatEx
                    {
                        wFormatTag = WaveFormatPcm, nChannels = 1, nSamplesPerSec = SampleRate,
                        wBitsPerSample = 16, nBlockAlign = 2, nAvgBytesPerSec = SampleRate * 2, cbSize = 0,
                    };
                    _callback = OnWaveInMessage;
                    if (waveInOpen(out _hWaveIn, WaveMapper, ref fmt, _callback, IntPtr.Zero, CallbackFunction) != 0
                        || _hWaveIn == IntPtr.Zero)
                    {
                        _hWaveIn = IntPtr.Zero;
                        return false;
                    }

                    _buffers = new byte[BufferCount][];
                    _headers = new WaveHdr[BufferCount];
                    _bufferHandles = new GCHandle[BufferCount];
                    _headerHandles = new GCHandle[BufferCount];
                    int hdrSize = Marshal.SizeOf<WaveHdr>();

                    for (int i = 0; i < BufferCount; i++)
                    {
                        _buffers[i] = new byte[BufferBytes];
                        _bufferHandles[i] = GCHandle.Alloc(_buffers[i], GCHandleType.Pinned);
                        _headers[i] = new WaveHdr
                        {
                            lpData = _bufferHandles[i].AddrOfPinnedObject(),
                            dwBufferLength = (uint)BufferBytes,
                            dwUser = (IntPtr)i,
                        };
                        _headerHandles[i] = GCHandle.Alloc(_headers[i], GCHandleType.Pinned);
                        IntPtr hdrPtr = _headerHandles[i].AddrOfPinnedObject();
                        if (waveInPrepareHeader(_hWaveIn, hdrPtr, (uint)hdrSize) != 0
                            || waveInAddBuffer(_hWaveIn, hdrPtr, (uint)hdrSize) != 0)
                        {
                            CleanupLocked();
                            return false;
                        }
                    }

                    _running = true;
                    if (waveInStart(_hWaveIn) != 0) { CleanupLocked(); return false; }
                    return true;
                }
                catch (Exception ex)
                {
                    Debug.WriteLine("[WinMmMicCapture] start failed: " + ex.Message);
                    CleanupLocked();
                    return false;
                }
            }
        }

        internal void Stop() { lock (_sync) CleanupLocked(); }

        public void Dispose()
        {
            lock (_sync)
            {
                if (_disposed) return;
                _disposed = true;
                CleanupLocked();
            }
        }

        private void OnWaveInMessage(IntPtr hwi, uint uMsg, IntPtr dwInstance, IntPtr dwParam1, IntPtr dwParam2)
        {
            if (uMsg != WimData || !_running || dwParam1 == IntPtr.Zero) return;
            try
            {
                var hdr = Marshal.PtrToStructure<WaveHdr>(dwParam1);
                int samples = (int)hdr.dwBytesRecorded / 2;
                if (samples > 0 && hdr.lpData != IntPtr.Zero)
                {
                    var pcm = new float[samples];
                    for (int i = 0; i < samples; i++)
                        pcm[i] = Marshal.ReadInt16(hdr.lpData, i * 2) / 32768f;
                    _onFrame(pcm);
                }
                if (_running && _hWaveIn != IntPtr.Zero)
                    waveInAddBuffer(_hWaveIn, dwParam1, (uint)Marshal.SizeOf<WaveHdr>());
            }
            catch { /* Ignore race during immediate teardown. */ }
        }

        private void CleanupLocked()
        {
            _running = false;
            IntPtr h = _hWaveIn;
            _hWaveIn = IntPtr.Zero;
            if (h != IntPtr.Zero)
            {
                try { waveInReset(h); } catch { }
                int hdrSize = Marshal.SizeOf<WaveHdr>();
                if (_headerHandles != null)
                {
                    for (int i = 0; i < _headerHandles.Length; i++)
                    {
                        if (_headerHandles[i].IsAllocated)
                            try { waveInUnprepareHeader(h, _headerHandles[i].AddrOfPinnedObject(), (uint)hdrSize); } catch { }
                    }
                }
                try { waveInClose(h); } catch { }
            }
            FreeHandles(_headerHandles);
            FreeHandles(_bufferHandles);
            _headerHandles = null;
            _bufferHandles = null;
            _headers = null;
            _buffers = null;
            _callback = null;
        }

        private static void FreeHandles(GCHandle[] handles)
        {
            if (handles == null) return;
            for (int i = 0; i < handles.Length; i++)
                if (handles[i].IsAllocated) handles[i].Free();
        }

        private delegate void WaveInProc(IntPtr hwi, uint uMsg, IntPtr dwInstance, IntPtr dwParam1, IntPtr dwParam2);

        [StructLayout(LayoutKind.Sequential)]
        private struct WaveFormatEx
        {
            public ushort wFormatTag, nChannels;
            public uint nSamplesPerSec, nAvgBytesPerSec;
            public ushort nBlockAlign, wBitsPerSample, cbSize;
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct WaveHdr
        {
            public IntPtr lpData;
            public uint dwBufferLength, dwBytesRecorded;
            public IntPtr dwUser;
            public uint dwFlags, dwLoops;
            public IntPtr lpNext, reserved;
        }

        [DllImport("winmm.dll")]
        private static extern int waveInOpen(out IntPtr phwi, uint uDeviceID, ref WaveFormatEx pwfx,
            WaveInProc dwCallback, IntPtr dwInstance, uint fdwOpen);
        [DllImport("winmm.dll")]
        private static extern int waveInPrepareHeader(IntPtr hwi, IntPtr pwh, uint cbwh);
        [DllImport("winmm.dll")]
        private static extern int waveInUnprepareHeader(IntPtr hwi, IntPtr pwh, uint cbwh);
        [DllImport("winmm.dll")]
        private static extern int waveInAddBuffer(IntPtr hwi, IntPtr pwh, uint cbwh);
        [DllImport("winmm.dll")]
        private static extern int waveInStart(IntPtr hwi);
        [DllImport("winmm.dll")]
        private static extern int waveInReset(IntPtr hwi);
        [DllImport("winmm.dll")]
        private static extern int waveInClose(IntPtr hwi);
    }
}
