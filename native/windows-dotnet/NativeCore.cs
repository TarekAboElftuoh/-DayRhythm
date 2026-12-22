using System;
using System.Runtime.InteropServices;

namespace DayRhythm
{
    /// <summary>
    /// P/Invoke bridge to the shared C++20 DayRhythmCore.dll library.
    /// </summary>
    internal static class NativeCore
    {
        private const string DllName = "DayRhythmCore.dll";

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int dr_spirc_encode(
            uint action,
            uint entityKind,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string entityId,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string clientId,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string opId,
            ulong lamportSeq,
            ulong timestampMs,
            byte deleted,
            byte[] payload,
            UIntPtr payloadLen,
            out IntPtr outBuf,
            out UIntPtr outLen
        );

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        private static extern void dr_free(IntPtr ptr);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int dr_lamport_wins(
            ulong localSeq,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string localClientId,
            ulong incomingSeq,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string incomingClientId
        );

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        private static extern IntPtr dr_tokenizer_load([MarshalAs(UnmanagedType.LPUTF8Str)] string modelPath);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        private static extern void dr_tokenizer_free(IntPtr handle);

        [DllImport(DllName, CallingConvention = CallingConvention.Cdecl)]
        private static extern int dr_tokenizer_encode(
            IntPtr handle,
            [MarshalAs(UnmanagedType.LPUTF8Str)] string text,
            int maxTokens,
            [Out] int[] outIds,
            out int outLen
        );

        private static bool? _tokenizerAvailable;

        public static bool IsTokenizerAvailable()
        {
            if (_tokenizerAvailable.HasValue) return _tokenizerAvailable.Value;
            try
            {
                if (!NativeLibrary.TryLoad(DllName, typeof(NativeCore).Assembly, null, out IntPtr lib))
                {
                    _tokenizerAvailable = false;
                    return false;
                }
                bool ok = NativeLibrary.TryGetExport(lib, "dr_tokenizer_load", out _)
                    && NativeLibrary.TryGetExport(lib, "dr_tokenizer_encode", out _)
                    && NativeLibrary.TryGetExport(lib, "dr_tokenizer_free", out _);
                NativeLibrary.Free(lib);
                _tokenizerAvailable = ok;
                return ok;
            }
            catch
            {
                _tokenizerAvailable = false;
                return false;
            }
        }

        public static IntPtr LoadTokenizer(string modelPath)
        {
            if (string.IsNullOrWhiteSpace(modelPath)) return IntPtr.Zero;
            try { return dr_tokenizer_load(modelPath); }
            catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException) { return IntPtr.Zero; }
        }

        public static void FreeTokenizer(IntPtr handle)
        {
            if (handle == IntPtr.Zero) return;
            try { dr_tokenizer_free(handle); }
            catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException) { }
        }

        public static int[] Tokenize(IntPtr handle, string text, int maxTokens = 512)
        {
            if (handle == IntPtr.Zero || maxTokens <= 0) return null;
            try
            {
                int[] buffer = new int[maxTokens];
                int rc = dr_tokenizer_encode(handle, text ?? "", maxTokens, buffer, out int len);
                if (rc != 0 || len <= 0 || len > maxTokens) return null;
                if (len == maxTokens) return buffer;
                int[] trimmed = new int[len];
                Array.Copy(buffer, trimmed, len);
                return trimmed;
            }
            catch (Exception ex) when (ex is DllNotFoundException or EntryPointNotFoundException) { return null; }
        }

        public static byte[] EncodeSpircFrame(
            uint action,
            uint entityKind,
            string entityId,
            string clientId,
            string opId,
            ulong lamportSeq,
            ulong timestampMs,
            bool deleted,
            byte[] payload
        )
        {
            try
            {
                byte[] safePayload = payload ?? Array.Empty<byte>();
                int rc = dr_spirc_encode(
                    action,
                    entityKind,
                    entityId ?? "",
                    clientId ?? "",
                    opId ?? "",
                    lamportSeq,
                    timestampMs,
                    deleted ? (byte)1 : (byte)0,
                    safePayload,
                    (UIntPtr)safePayload.Length,
                    out IntPtr outPtr,
                    out UIntPtr outLen
                );
                if (rc != 0 || outPtr == IntPtr.Zero) return null;
                try
                {
                    int len = (int)outLen.ToUInt64();
                    byte[] managed = new byte[len];
                    if (len > 0) Marshal.Copy(outPtr, managed, 0, len);
                    return managed;
                }
                finally
                {
                    dr_free(outPtr);
                }
            }
            catch (DllNotFoundException)
            {
                return null; // Managed fallback: DayRhythmCore.dll not bundled
            }
        }

        public static bool LamportWins(ulong localSeq, string localClientId, ulong incomingSeq, string incomingClientId)
        {
            try
            {
                return dr_lamport_wins(localSeq, localClientId ?? "", incomingSeq, incomingClientId ?? "") == 1;
            }
            catch
            {
                if (incomingSeq != localSeq) return incomingSeq > localSeq;
                return string.CompareOrdinal(incomingClientId ?? "", localClientId ?? "") > 0;
            }
        }
    }
}
