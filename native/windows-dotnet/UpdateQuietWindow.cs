using System.Collections.Generic;
using System.Linq;

namespace DayRhythm
{
    /// <summary>A silent install closes the app, so it waits while an alert is up or due soon.</summary>
    internal static class UpdateQuietWindow
    {
        internal const long QuietMs = 10 * 60_000;
        private const long GraceMs = 90_000;

        // The page reports its next reminders with every capsule state.
        internal static long[] Targets(CapsuleStatePayload state) =>
            (state.upcomingQueue ?? System.Array.Empty<CapsuleQueueItem>())
                .Where(item => item != null).Select(item => item.targetEpochMs)
                .Append(state.targetEpochMs).Append(state.secondaryTargetEpochMs).ToArray();

        internal static bool IsQuiet(long nowMs, bool alertActive, IEnumerable<long> upcoming) =>
            !alertActive && !upcoming.Any(at => at > nowMs - GraceMs && at <= nowMs + QuietMs);
    }
}
