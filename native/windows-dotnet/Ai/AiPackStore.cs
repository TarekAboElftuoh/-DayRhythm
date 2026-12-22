using System;
using System.IO;
using System.Linq;
using System.Security.Cryptography;
using System.Text.Json;

namespace DayRhythm.Ai
{
    internal static class AiPackStore
    {
        private const string ReadyFileName = "ready.json";
        private const double SpaceHeadroomFactor = 1.2;

        internal static string RootDir()
        {
            string dir = Path.Combine(AppConfig.GetDataDir(), "ai-models");
            Directory.CreateDirectory(dir);
            return dir;
        }

        internal static string PackRootDir(string packId) => Path.Combine(RootDir(), packId);

        internal static string PackVersionDir(AiPackDefinition pack) =>
            Path.Combine(PackRootDir(pack.PackId), pack.Version);

        internal static string FinalFile(AiPackDefinition pack, AiPackFile file) =>
            Path.Combine(PackVersionDir(pack), file.Name);

        internal static string PartFile(AiPackDefinition pack, AiPackFile file) =>
            Path.Combine(PackVersionDir(pack), file.Name + ".part");

        internal static string ExtractedDir(AiPackDefinition pack) =>
            Path.Combine(PackVersionDir(pack), "extracted");

        internal static string ReadyFile(AiPackDefinition pack) =>
            Path.Combine(PackVersionDir(pack), ReadyFileName);

        internal static bool IsSinglePackReady(AiPackDefinition pack)
        {
            if (!pack.IsDownloadable() || !File.Exists(ReadyFile(pack))) return false;
            foreach (var f in pack.Files)
            {
                if (!File.Exists(FinalFile(pack, f))) return false;
                if (f.Unzip && !Directory.Exists(ExtractedDir(pack))) return false;
            }
            return true;
        }

        internal static bool IsReadyWithRequired(AiPackManifest manifest, AiPackDefinition pack)
        {
            if (!IsSinglePackReady(pack)) return false;
            foreach (var req in manifest.RequiredForWindows(pack))
            {
                if (!IsSinglePackReady(req)) return false;
            }
            return true;
        }

        internal static long BytesDone(AiPackDefinition pack)
        {
            long sum = 0;
            foreach (var f in pack.Files)
            {
                string fin = FinalFile(pack, f);
                if (File.Exists(fin)) sum += new FileInfo(fin).Length;
                else
                {
                    string part = PartFile(pack, f);
                    if (File.Exists(part)) sum += new FileInfo(part).Length;
                }
            }
            return sum;
        }

        internal static long BytesDoneWithRequired(AiPackManifest manifest, AiPackDefinition pack)
        {
            long sum = BytesDone(pack);
            foreach (var req in manifest.RequiredForWindows(pack)) sum += BytesDone(req);
            return sum;
        }

        internal static long InstalledBytesWithRequired(AiPackManifest manifest, AiPackDefinition pack)
        {
            if (!IsReadyWithRequired(manifest, pack)) return 0L;
            long sum = pack.Files.Sum(f => File.Exists(FinalFile(pack, f)) ? new FileInfo(FinalFile(pack, f)).Length : 0L);
            foreach (var req in manifest.RequiredForWindows(pack))
            {
                sum += req.Files.Sum(f => File.Exists(FinalFile(req, f)) ? new FileInfo(FinalFile(req, f)).Length : 0L);
            }
            return sum;
        }

        internal static bool HasPartFiles(AiPackManifest manifest, AiPackDefinition pack)
        {
            if (pack.Files.Any(f => File.Exists(PartFile(pack, f)) && new FileInfo(PartFile(pack, f)).Length > 0))
                return true;
            return manifest.RequiredForWindows(pack).Any(r =>
                r.Files.Any(f => File.Exists(PartFile(r, f)) && new FileInfo(PartFile(r, f)).Length > 0));
        }

        internal static long AvailableDiskBytes()
        {
            try
            {
                string root = Path.GetPathRoot(RootDir());
                return string.IsNullOrEmpty(root) ? -1L : new DriveInfo(root).AvailableFreeSpace;
            }
            catch
            {
                return -1L;
            }
        }

        internal static bool HasEnoughSpace(long remainingBytes)
        {
            if (remainingBytes <= 0L) return true;
            long avail = AvailableDiskBytes();
            if (avail < 0L) return true;
            return avail >= (long)Math.Ceiling(remainingBytes * SpaceHeadroomFactor);
        }

        internal static bool VerifyFileSha256(string filePath, string expectedHex)
        {
            if (!File.Exists(filePath) || !AiPackManifest.IsValidSha256(expectedHex)) return false;
            try
            {
                byte[] expected = Convert.FromHexString(expectedHex);
                using FileStream fs = File.OpenRead(filePath);
                using SHA256 sha = SHA256.Create();
                byte[] actual = sha.ComputeHash(fs);
                return CryptographicOperations.FixedTimeEquals(actual, expected);
            }
            catch
            {
                return false;
            }
        }

        internal static bool VerifyPackWithRequired(AiPackManifest manifest, AiPackDefinition pack)
        {
            foreach (var req in manifest.RequiredForWindows(pack))
            {
                if (!VerifySinglePack(req)) return false;
            }
            return VerifySinglePack(pack);
        }

        internal static bool VerifySinglePack(AiPackDefinition pack)
        {
            if (!pack.IsDownloadable()) return false;
            foreach (var f in pack.Files)
            {
                if (!VerifyFileSha256(FinalFile(pack, f), f.Sha256))
                {
                    TryDeleteFile(ReadyFile(pack));
                    return false;
                }
            }
            return true;
        }

        internal static void WriteReadyMarker(AiPackDefinition pack)
        {
            string dir = PackVersionDir(pack);
            Directory.CreateDirectory(dir);
            string tmp = ReadyFile(pack) + ".tmp";
            string json = JsonSerializer.Serialize(new
            {
                packId = pack.PackId,
                version = pack.Version,
                verifiedAtMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds(),
            });
            using (var fs = new FileStream(tmp, FileMode.Create, FileAccess.Write, FileShare.None))
            using (var sw = new StreamWriter(fs))
            {
                sw.Write(json);
                sw.Flush();
                fs.Flush(true);
            }
            File.Move(tmp, ReadyFile(pack), overwrite: true);
        }

        internal static void DeletePackAndUnusedRequires(AiPackManifest manifest, AiPackDefinition pack)
        {
            DeletePackDir(pack.PackId);
            foreach (var req in manifest.RequiredForWindows(pack))
            {
                bool stillNeeded = manifest.AllPacks.Any(other =>
                    other.PackId != pack.PackId
                    && other.Requires.Contains(req.PackId, StringComparer.Ordinal)
                    && IsSinglePackReady(other));
                if (!stillNeeded) DeletePackDir(req.PackId);
            }
        }

        internal static void DeletePackDir(string packId)
        {
            if (string.IsNullOrEmpty(packId) || packId.Contains("..") || packId.Contains('/') || packId.Contains('\\'))
                return;
            string dir = PackRootDir(packId);
            if (Directory.Exists(dir)) Directory.Delete(dir, true);
        }

        internal static object BuildStatusPayload(
            AiPackDefinition pack, string state, long bytesDone,
            long bytesTotal, long installedBytes, string errorCode = null) => new
        {
            packId = pack.PackId,
            version = pack.Version,
            state,
            bytesDone = Math.Max(0L, bytesDone),
            bytesTotal = Math.Max(0L, bytesTotal),
            installedBytes = Math.Max(0L, installedBytes),
            errorCode,
        };

        private static void TryDeleteFile(string path)
        {
            try { if (File.Exists(path)) File.Delete(path); } catch { }
        }
    }
}
