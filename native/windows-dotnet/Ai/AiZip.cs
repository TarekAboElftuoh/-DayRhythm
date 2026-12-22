using System;
using System.IO;
using System.IO.Compression;

namespace DayRhythm.Ai
{
    internal static class AiZip
    {
        private const int MaxZipEntries = 500;
        private const long MaxZipEntryBytes = 128L * 1024 * 1024;
        private const long MaxZipTotalBytes = 256L * 1024 * 1024;

        internal static void ExtractSafely(string zipPath, string targetDir)
        {
            string stagingDir = targetDir + ".extract-tmp";
            if (Directory.Exists(stagingDir)) Directory.Delete(stagingDir, true);
            Directory.CreateDirectory(stagingDir);

            string fullRoot = Path.GetFullPath(stagingDir)
                .TrimEnd(Path.DirectorySeparatorChar, Path.AltDirectorySeparatorChar)
                + Path.DirectorySeparatorChar;

            int entries = 0;
            long totalBytes = 0;
            byte[] buf = new byte[65536];

            try
            {
                using (ZipArchive archive = ZipFile.OpenRead(zipPath))
                {
                    foreach (ZipArchiveEntry entry in archive.Entries)
                    {
                        if (++entries > MaxZipEntries)
                            throw new InvalidDataException("Too many zip entries");

                        string destPath = Path.GetFullPath(Path.Combine(stagingDir, entry.FullName));
                        if (!destPath.StartsWith(fullRoot, StringComparison.OrdinalIgnoreCase))
                            throw new InvalidDataException("Zip Slip detected");

                        if (string.IsNullOrEmpty(entry.Name))
                        {
                            Directory.CreateDirectory(destPath);
                            continue;
                        }

                        string parent = Path.GetDirectoryName(destPath);
                        if (!string.IsNullOrEmpty(parent)) Directory.CreateDirectory(parent);

                        long entryBytes = 0;
                        using Stream src = entry.Open();
                        using FileStream dst = new FileStream(destPath, FileMode.Create, FileAccess.Write, FileShare.None);
                        int n;
                        while ((n = src.Read(buf, 0, buf.Length)) > 0)
                        {
                            entryBytes += n;
                            totalBytes += n;
                            if (entryBytes > MaxZipEntryBytes || totalBytes > MaxZipTotalBytes)
                                throw new InvalidDataException("Zip size limit exceeded");
                            dst.Write(buf, 0, n);
                        }
                        dst.Flush(true);
                    }
                }

                if (Directory.Exists(targetDir)) Directory.Delete(targetDir, true);
                Directory.Move(stagingDir, targetDir);
            }
            catch
            {
                if (Directory.Exists(stagingDir))
                {
                    try { Directory.Delete(stagingDir, true); } catch { }
                }
                throw;
            }
        }
    }
}
