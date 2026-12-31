$ErrorActionPreference = 'Stop'
$nativeDir = Split-Path -Parent $PSScriptRoot
$imports = [System.Collections.Generic.HashSet[string]]::new()
$sources = foreach ($file in @('NetworkClock.cs', 'SafeLog.cs')) {
    $lines = Get-Content -LiteralPath (Join-Path $nativeDir $file)
    ($lines | Where-Object {
        if ($_ -match '^using .*;$') { [void]$imports.Add($_); return $false }
        return $true
    }) -join "`n"
}
$harness = @'
namespace DayRhythm
{
    public static class HardeningTests
    {
        private static void Check(bool condition, string message)
        {
            if (!condition) throw new Exception(message);
        }

        public static string Run(string dir)
        {
            Check(NetworkClock.Pick(new List<long> { 900000, 40, 55 }) == 55, "One wrong time server moved the clock.");
            var request = new byte[48]; request[40] = 7;
            var reply = new byte[48]; reply[0] = 0x24; reply[1] = 2; reply[24] = 7; reply[40] = 1;
            Check(NetworkClock.IsValidReply(request, reply, 48), "A good time reply was refused.");
            reply[1] = 0;
            Check(!NetworkClock.IsValidReply(request, reply, 48), "A refusal was used as the time.");
            reply[1] = 2; reply[24] = 8;
            Check(!NetworkClock.IsValidReply(request, reply, 48), "A reply to another request was accepted.");

            string log = Path.Combine(dir, "crash.log");
            File.WriteAllBytes(log, new byte[SafeLog.MaxBytes]);
            SafeLog.Append(log, "a");
            Check(new FileInfo(log).Length == 1 && File.Exists(log + ".old"), "A full log was not rotated.");
            Check(!SafeLog.Describe(new InvalidOperationException("medicine name")).Contains("medicine"), "Exception text reached the log.");
            Check(SafeLog.MessageType("{\"type\":\"screenShieldSync\",\"v\":1}") == "screenShieldSync", "Message type lost.");
            Check(SafeLog.MessageType("not json") == "?", "Bad message broke the log line.");
            return "Windows hardening: time replies and safe logs passed.";
        }
    }
}
'@
$testRoot = [System.IO.Directory]::CreateTempSubdirectory('dayrhythm-hardening-').FullName
try {
    $imports = @($imports) + 'using System.IO;' | Select-Object -Unique
    Add-Type -TypeDefinition (($imports + $sources + $harness) -join "`n")
    [DayRhythm.HardeningTests]::Run($testRoot)
}
finally {
    [System.IO.Directory]::Delete($testRoot, $true)
}
