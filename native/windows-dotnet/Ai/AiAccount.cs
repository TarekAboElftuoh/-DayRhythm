using System;
using System.IO;
using System.Security.Cryptography;
using System.Text;

namespace DayRhythm.Ai
{
    /// <summary>
    /// Stores the active account UID locally for native AI features and alarm-time access.
    /// An empty UID means signed out (no voice control, aliases, or owner-scoped data).
    /// </summary>
    internal static class AiAccount
    {
        private static readonly object Sync = new object();
        private static bool _loaded;
        private static string _uid = "";
        private static string _uidHash = "";

        public static string CurrentUid
        {
            get
            {
                lock (Sync)
                {
                    EnsureLoadedLocked();
                    return _uid;
                }
            }
        }

        public static string CurrentUidHash
        {
            get
            {
                lock (Sync)
                {
                    EnsureLoadedLocked();
                    return _uidHash;
                }
            }
        }

        public static bool SetUid(string rawUid)
        {
            string normalized = rawUid ?? "";
            if (!IsValidUid(normalized)) return false;

            lock (Sync)
            {
                EnsureLoadedLocked();
                if (string.Equals(_uid, normalized, StringComparison.Ordinal)) return false;
                _uid = normalized;
                _uidHash = HashUid(normalized);
                PersistLocked(normalized);
                return true;
            }
        }

        public static string HashUid(string uid)
        {
            if (string.IsNullOrEmpty(uid)) return "";
            byte[] bytes = SHA256.HashData(Encoding.UTF8.GetBytes(uid));
            return Convert.ToHexString(bytes).ToLowerInvariant();
        }

        private static bool IsValidUid(string uid) =>
            uid.Length <= 128 && (uid.Length == 0 || !string.IsNullOrWhiteSpace(uid));

        private static string GetAccountFilePath() =>
            Path.Combine(AppConfig.GetDataDir(), "ai-account.txt");

        private static void EnsureLoadedLocked()
        {
            if (_loaded) return;
            _loaded = true;
            try
            {
                string path = GetAccountFilePath();
                if (!File.Exists(path)) return;
                string stored = File.ReadAllText(path, Encoding.UTF8).Trim();
                if (IsValidUid(stored))
                {
                    _uid = stored;
                    _uidHash = HashUid(stored);
                }
            }
            catch
            {
                _uid = "";
                _uidHash = "";
            }
        }

        private static void PersistLocked(string uid)
        {
            try
            {
                string path = GetAccountFilePath();
                if (uid.Length == 0)
                {
                    if (File.Exists(path)) File.Delete(path);
                    return;
                }
                string tmp = path + ".tmp";
                File.WriteAllText(tmp, uid, Encoding.UTF8);
                File.Move(tmp, path, overwrite: true);
            }
            catch
            {
                // Keep in-memory state even if disk persistence fails.
            }
        }
    }
}
