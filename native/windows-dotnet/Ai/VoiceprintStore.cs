using System;
using System.IO;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.Json;

namespace DayRhythm.Ai
{
    /// <summary>
    /// DPAPI-encrypted (CurrentUser) per-UID voiceprint storage.
    /// Files live at {dataDir}\ai-voiceprints\{sha256(uid)}.dpapi with uid bound inside the ciphertext.
    /// Raw audio is never stored and embeddings never leave native C#.
    /// </summary>
    internal sealed class VoiceprintStore
    {
        private const int CurrentVersion = 1;
        private const uint CryptProtectUiForbidden = 0x1;

        private readonly object _sync = new object();
        private string _activeUid = "";
        private float[] _activeCentroid;
        private int _activeEnrolledCount;

        internal void SetActiveUid(string uid)
        {
            string normalized = uid ?? "";
            lock (_sync)
            {
                if (string.Equals(_activeUid, normalized, StringComparison.Ordinal) && _activeCentroid != null)
                    return;

                ClearActiveLocked();
                _activeUid = normalized;
                if (string.IsNullOrEmpty(normalized)) return;

                if (TryLoadFromDisk(normalized, out float[] centroid, out int count))
                {
                    _activeCentroid = centroid;
                    _activeEnrolledCount = count;
                }
            }
        }

        internal bool TryGetActiveEmbedding(string expectedUid, out float[] centroid, out int enrolledCount)
        {
            lock (_sync)
            {
                if (string.IsNullOrEmpty(expectedUid)
                    || !string.Equals(_activeUid, expectedUid, StringComparison.Ordinal)
                    || _activeCentroid == null
                    || _activeCentroid.Length != SpeakerGate.EmbeddingDim)
                {
                    centroid = null;
                    enrolledCount = 0;
                    return false;
                }
                centroid = (float[])_activeCentroid.Clone();
                enrolledCount = _activeEnrolledCount;
                return true;
            }
        }

        internal bool HasReadyVoiceprint(string uid)
        {
            if (string.IsNullOrEmpty(uid)) return false;
            lock (_sync)
            {
                if (string.Equals(_activeUid, uid, StringComparison.Ordinal) && _activeCentroid != null) return true;
            }
            return TryLoadFromDisk(uid, out _, out _);
        }

        internal int GetEnrolledCount(string uid)
        {
            if (string.IsNullOrEmpty(uid)) return 0;
            lock (_sync)
            {
                if (string.Equals(_activeUid, uid, StringComparison.Ordinal) && _activeCentroid != null)
                    return _activeEnrolledCount;
            }
            return TryLoadFromDisk(uid, out _, out int count) ? count : 0;
        }

        internal bool Save(string uid, float[] centroid, int enrolledCount)
        {
            if (string.IsNullOrEmpty(uid) || centroid == null || centroid.Length != SpeakerGate.EmbeddingDim)
                return false;

            string path = GetVoiceprintPath(uid);
            if (string.IsNullOrEmpty(path)) return false;

            try
            {
                Directory.CreateDirectory(Path.GetDirectoryName(path));
                var record = new StoredVoiceprint
                {
                    Version = CurrentVersion, Uid = uid, EnrolledCount = enrolledCount, Embedding = centroid,
                };
                byte[] plain = JsonSerializer.SerializeToUtf8Bytes(record);
                byte[] entropy = Encoding.UTF8.GetBytes("dr-vp-v1:" + AiAccount.HashUid(uid));
                byte[] cipher = RunDpapi(plain, entropy, protect: true);
                Array.Clear(plain, 0, plain.Length);
                if (cipher == null) return false;

                string tmp = path + ".tmp";
                File.WriteAllBytes(tmp, cipher);
                File.Move(tmp, path, overwrite: true);

                lock (_sync)
                {
                    if (string.Equals(_activeUid, uid, StringComparison.Ordinal))
                    {
                        _activeCentroid = (float[])centroid.Clone();
                        _activeEnrolledCount = enrolledCount;
                    }
                }
                return true;
            }
            catch { return false; }
        }

        internal void Delete(string uid)
        {
            if (string.IsNullOrEmpty(uid)) return;
            lock (_sync)
            {
                if (string.Equals(_activeUid, uid, StringComparison.Ordinal)) ClearActiveLocked();
            }
            try
            {
                string path = GetVoiceprintPath(uid);
                if (!string.IsNullOrEmpty(path) && File.Exists(path)) File.Delete(path);
            }
            catch { /* Ignore disk delete races. */ }
        }

        private void ClearActiveLocked()
        {
            if (_activeCentroid != null) Array.Clear(_activeCentroid, 0, _activeCentroid.Length);
            _activeCentroid = null;
            _activeEnrolledCount = 0;
        }

        private static string GetVoiceprintPath(string uid)
        {
            string hash = AiAccount.HashUid(uid);
            return string.IsNullOrEmpty(hash) ? "" : Path.Combine(AppConfig.GetDataDir(), "ai-voiceprints", hash + ".dpapi");
        }

        private static bool TryLoadFromDisk(string uid, out float[] centroid, out int enrolledCount)
        {
            centroid = null;
            enrolledCount = 0;
            string path = GetVoiceprintPath(uid);
            if (string.IsNullOrEmpty(path) || !File.Exists(path)) return false;

            try
            {
                byte[] cipher = File.ReadAllBytes(path);
                byte[] entropy = Encoding.UTF8.GetBytes("dr-vp-v1:" + AiAccount.HashUid(uid));
                byte[] plain = RunDpapi(cipher, entropy, protect: false);
                if (plain == null) return false;
                try
                {
                    var record = JsonSerializer.Deserialize<StoredVoiceprint>(plain);
                    if (record == null || record.Version != CurrentVersion
                        || !string.Equals(record.Uid, uid, StringComparison.Ordinal)
                        || record.Embedding == null || record.Embedding.Length != SpeakerGate.EmbeddingDim)
                        return false;
                    centroid = SpeakerGate.L2Normalize(record.Embedding);
                    enrolledCount = record.EnrolledCount;
                    return true;
                }
                finally { Array.Clear(plain, 0, plain.Length); }
            }
            catch { return false; }
        }

        private static byte[] RunDpapi(byte[] input, byte[] entropy, bool protect)
        {
            var inHandle = GCHandle.Alloc(input, GCHandleType.Pinned);
            var entHandle = GCHandle.Alloc(entropy, GCHandleType.Pinned);
            var outBlob = new DataBlob();
            try
            {
                var inBlob = new DataBlob { cbData = input.Length, pbData = inHandle.AddrOfPinnedObject() };
                var entBlob = new DataBlob { cbData = entropy.Length, pbData = entHandle.AddrOfPinnedObject() };
                bool ok = protect
                    ? CryptProtectData(ref inBlob, null, ref entBlob, IntPtr.Zero, IntPtr.Zero, CryptProtectUiForbidden, out outBlob)
                    : CryptUnprotectData(ref inBlob, IntPtr.Zero, ref entBlob, IntPtr.Zero, IntPtr.Zero, CryptProtectUiForbidden, out outBlob);
                if (!ok || outBlob.pbData == IntPtr.Zero || outBlob.cbData <= 0) return null;

                var result = new byte[outBlob.cbData];
                Marshal.Copy(outBlob.pbData, result, 0, outBlob.cbData);
                return result;
            }
            finally
            {
                if (outBlob.pbData != IntPtr.Zero) LocalFree(outBlob.pbData);
                if (inHandle.IsAllocated) inHandle.Free();
                if (entHandle.IsAllocated) entHandle.Free();
            }
        }

        private sealed class StoredVoiceprint
        {
            public int Version { get; set; }
            public string Uid { get; set; } = "";
            public int EnrolledCount { get; set; }
            public float[] Embedding { get; set; }
        }

        [StructLayout(LayoutKind.Sequential)]
        private struct DataBlob { public int cbData; public IntPtr pbData; }

        [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern bool CryptProtectData(ref DataBlob pDataIn, string szDataDescr,
            ref DataBlob pOptionalEntropy, IntPtr pvReserved, IntPtr pPromptStruct, uint dwFlags, out DataBlob pDataOut);

        [DllImport("crypt32.dll", SetLastError = true, CharSet = CharSet.Unicode)]
        private static extern bool CryptUnprotectData(ref DataBlob pDataIn, IntPtr ppszDataDescr,
            ref DataBlob pOptionalEntropy, IntPtr pvReserved, IntPtr pPromptStruct, uint dwFlags, out DataBlob pDataOut);

        [DllImport("kernel32.dll")]
        private static extern IntPtr LocalFree(IntPtr hMem);
    }
}
