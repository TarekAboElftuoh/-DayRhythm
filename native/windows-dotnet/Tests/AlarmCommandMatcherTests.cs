using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using DayRhythm.Ai;
using Xunit;

namespace DayRhythm.Tests
{
    public class AlarmCommandMatcherTests
    {
        public static IEnumerable<object[]> Cases() =>
            File.ReadLines(Path.Combine(AppContext.BaseDirectory, "alarm-command-cases.txt"))
                .Where(line => line.Length > 0 && !line.StartsWith('#'))
                .Select(line => line.Split('|', 2))
                .Select(parts => new object[] { parts[0], parts[1] });

        [Theory]
        [MemberData(nameof(Cases))]
        public void MatchesSharedCase(string expected, string transcript) =>
            Assert.Equal(expected, AlarmCommandMatcher.MatchTranscript(transcript).ToString());

        [Fact]
        public void NullTranscriptIsNone() =>
            Assert.Equal(AlarmVoiceCommand.None, AlarmCommandMatcher.MatchTranscript(null));
    }
}
