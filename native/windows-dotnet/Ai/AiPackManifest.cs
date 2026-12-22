using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace DayRhythm.Ai
{
    internal sealed class AiPackFile
    {
        public string Name { get; init; } = "";
        public string Url { get; init; } = "";
        public long Bytes { get; init; }
        public string Sha256 { get; init; } = "";
        public bool Unzip { get; init; }

        public bool IsValid()
        {
            if (string.IsNullOrWhiteSpace(Name) || Name.Contains("..") || Name.Contains('/') || Name.Contains('\\'))
                return false;
            if (Bytes <= 0 || !AiPackManifest.IsValidSha256(Sha256))
                return false;
            return AiPackManifest.IsAllowedUrl(Url);
        }
    }

    internal sealed class AiPackLlmConfig
    {
        public string Profile { get; init; } = "";
        public int Ctx { get; init; } = 2048;
        public string Model { get; init; } = "";
        public string Mmproj { get; init; } = "";
    }

    internal sealed class AiPackDefinition
    {
        public string PackId { get; init; } = "";
        public string Slot { get; init; } = "";
        public string Version { get; init; } = "";
        public bool ComingSoon { get; init; }
        public bool Candidate { get; init; }
        public string[] Platforms { get; init; } = Array.Empty<string>();
        public string[] Requires { get; init; } = Array.Empty<string>();
        public AiPackLlmConfig Llm { get; init; }
        public AiPackFile[] Files { get; init; } = Array.Empty<AiPackFile>();

        public bool AppliesToWindows() =>
            Platforms.Length == 0 || Platforms.Any(p => string.Equals(p, "windows", StringComparison.OrdinalIgnoreCase));

        public bool IsRuntime => string.Equals(Slot, "runtime", StringComparison.OrdinalIgnoreCase);

        public bool IsDownloadable() =>
            !ComingSoon && AppliesToWindows() && Files.Length > 0 && Files.All(f => f.IsValid());

        public long OwnBytes() => Files.Sum(f => Math.Max(0L, f.Bytes));
    }

    internal sealed class AiPackManifest
    {
        private static readonly Regex Sha256Re = new Regex("^[0-9a-f]{64}$", RegexOptions.Compiled);
        private static readonly Regex OwnReleaseRe = new Regex(
            "^https://github\\.com/TarekAboElftuoh/-DayRhythm/releases/download/ai-models-[^/]+/[^/]+$",
            RegexOptions.Compiled);
        private static readonly Regex HfPinnedRe = new Regex(
            "^https://huggingface\\.co/[^/]+/[^/]+/resolve/[0-9a-f]{7,40}/.+$",
            RegexOptions.Compiled);

        private static readonly object Sync = new object();
        private static AiPackManifest _cached;

        private readonly Dictionary<string, AiPackDefinition> _byId;
        private readonly List<AiPackDefinition> _ordered;

        private AiPackManifest(List<AiPackDefinition> packs)
        {
            _ordered = packs;
            _byId = new Dictionary<string, AiPackDefinition>(StringComparer.Ordinal);
            foreach (var p in packs) _byId[p.PackId] = p;
        }

        internal static bool IsValidSha256(string hex) => !string.IsNullOrEmpty(hex) && Sha256Re.IsMatch(hex);

        internal static bool IsAllowedUrl(string url) =>
            !string.IsNullOrEmpty(url) && (OwnReleaseRe.IsMatch(url) || HfPinnedRe.IsMatch(url));

        internal static AiPackManifest Load()
        {
            if (_cached != null) return _cached;
            lock (Sync)
            {
                if (_cached != null) return _cached;
                _cached = Parse(Path.Combine(AppContext.BaseDirectory, "ai-packs.json"));
                return _cached;
            }
        }

        internal AiPackDefinition Find(string packId) =>
            !string.IsNullOrEmpty(packId) && _byId.TryGetValue(packId, out var pack) ? pack : null;

        internal IReadOnlyList<AiPackDefinition> AllPacks => _ordered;

        internal IEnumerable<AiPackDefinition> VisiblePacks() =>
            _ordered.Where(p => !p.Candidate && !p.IsRuntime && p.AppliesToWindows());

        internal List<AiPackDefinition> RequiredForWindows(AiPackDefinition pack)
        {
            var list = new List<AiPackDefinition>();
            foreach (string reqId in pack.Requires)
            {
                if (_byId.TryGetValue(reqId, out var req) && req.AppliesToWindows())
                    list.Add(req);
            }
            return list;
        }

        internal long TotalBytesWithRequired(AiPackDefinition pack)
        {
            long sum = pack.OwnBytes();
            foreach (var req in RequiredForWindows(pack)) sum += req.OwnBytes();
            return sum;
        }

        private static AiPackManifest Parse(string path)
        {
            var packs = new List<AiPackDefinition>();
            if (!File.Exists(path)) return new AiPackManifest(packs);
            try
            {
                using JsonDocument doc = JsonDocument.Parse(File.ReadAllText(path));
                if (!doc.RootElement.TryGetProperty("packs", out var arr) || arr.ValueKind != JsonValueKind.Array)
                    return new AiPackManifest(packs);

                foreach (JsonElement el in arr.EnumerateArray())
                {
                    if (el.ValueKind != JsonValueKind.Object) continue;
                    packs.Add(ParsePack(el));
                }
            }
            catch
            {
                // Return empty manifest on malformed file.
            }
            return new AiPackManifest(packs);
        }

        private static AiPackDefinition ParsePack(JsonElement el)
        {
            var files = new List<AiPackFile>();
            if (el.TryGetProperty("files", out var fArr) && fArr.ValueKind == JsonValueKind.Array)
            {
                foreach (JsonElement f in fArr.EnumerateArray())
                {
                    if (f.ValueKind != JsonValueKind.Object) continue;
                    files.Add(new AiPackFile
                    {
                        Name = Str(f, "name"),
                        Url = Str(f, "url"),
                        Bytes = f.TryGetProperty("bytes", out var b) && b.TryGetInt64(out long bv) ? bv : 0L,
                        Sha256 = Str(f, "sha256").ToLowerInvariant(),
                        Unzip = f.TryGetProperty("unzip", out var u) && u.ValueKind == JsonValueKind.True,
                    });
                }
            }
            return new AiPackDefinition
            {
                PackId = Str(el, "packId"),
                Slot = Str(el, "slot"),
                Version = Str(el, "version"),
                ComingSoon = el.TryGetProperty("comingSoon", out var cs) && cs.ValueKind == JsonValueKind.True,
                Candidate = el.TryGetProperty("candidate", out var ca) && ca.ValueKind == JsonValueKind.True,
                Platforms = StrArray(el, "platforms"),
                Requires = StrArray(el, "requires"),
                Llm = ParseLlm(el),
                Files = files.ToArray(),
            };
        }

        private static AiPackLlmConfig ParseLlm(JsonElement el)
        {
            if (!el.TryGetProperty("llm", out var llm) || llm.ValueKind != JsonValueKind.Object) return null;
            int ctx = llm.TryGetProperty("ctx", out var c) && c.TryGetInt32(out int cv) && cv > 0 ? cv : 2048;
            return new AiPackLlmConfig
            {
                Profile = Str(llm, "profile"),
                Ctx = ctx,
                Model = Str(llm, "model"),
                Mmproj = Str(llm, "mmproj"),
            };
        }

        private static string Str(JsonElement el, string prop) =>
            el.TryGetProperty(prop, out var v) && v.ValueKind == JsonValueKind.String ? (v.GetString() ?? "") : "";

        private static string[] StrArray(JsonElement el, string prop)
        {
            if (!el.TryGetProperty(prop, out var arr) || arr.ValueKind != JsonValueKind.Array)
                return Array.Empty<string>();
            var list = new List<string>();
            foreach (var item in arr.EnumerateArray())
            {
                if (item.ValueKind == JsonValueKind.String && !string.IsNullOrEmpty(item.GetString()))
                    list.Add(item.GetString());
            }
            return list.ToArray();
        }
    }
}
