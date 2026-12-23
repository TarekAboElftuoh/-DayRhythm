using System;
using System.Threading;

namespace DayRhythm.Ai
{
    internal enum AlarmVoiceCommand
    {
        None = 0,
        Done = 1,
        Snooze = 2,
        Dismiss = 3,
    }

    /// <summary>
    /// Pluggable STT command interface for alarm voice control.
    /// Keeps Silero VAD + WeSpeaker owner gate decoupled from the alarm STT model choice.
    /// </summary>
    internal interface IAlarmCommandStt : IDisposable
    {
        bool IsAvailable { get; }
        AlarmVoiceCommand RecognizeCommand(ReadOnlySpan<float> pcm16k, CancellationToken ct);
    }

    /// <summary>
    /// Default no-op STT provider used until a verified Egyptian/Arabic alarm STT pack is installed.
    /// </summary>
    internal sealed class NullAlarmCommandStt : IAlarmCommandStt
    {
        public bool IsAvailable => false;

        public AlarmVoiceCommand RecognizeCommand(ReadOnlySpan<float> pcm16k, CancellationToken ct) =>
            AlarmVoiceCommand.None;

        public void Dispose() { }
    }

    /// <summary>
    /// Shared Arabic/Egyptian alarm phrase matcher for pluggable IAlarmCommandStt providers.
    /// </summary>
    internal static class AlarmCommandMatcher
    {
        private static readonly string[] SnoozeKeywords =
        {
            "تأجيل", "تاجيل", "أجل", "اجل", "غفوة", "غفوه", "شوية", "شويه", "كمان", "snooze",
        };

        private static readonly string[] DismissKeywords =
        {
            "إيقاف", "ايقاف", "وقف", "اقفل", "أقفل", "قفل", "اسكت", "إلغاء", "الغاء", "stop", "dismiss",
        };

        private static readonly string[] DoneKeywords =
        {
            "تم خلاص", "خلصت", "عملتها", "شربت", "صحيت", "تم", "done",
        };

        internal static AlarmVoiceCommand MatchTranscript(string transcript)
        {
            if (string.IsNullOrWhiteSpace(transcript)) return AlarmVoiceCommand.None;
            string norm = transcript.Trim().ToLowerInvariant();

            for (int i = 0; i < SnoozeKeywords.Length; i++)
                if (norm.Contains(SnoozeKeywords[i], StringComparison.Ordinal)) return AlarmVoiceCommand.Snooze;

            for (int i = 0; i < DismissKeywords.Length; i++)
                if (norm.Contains(DismissKeywords[i], StringComparison.Ordinal)) return AlarmVoiceCommand.Dismiss;

            for (int i = 0; i < DoneKeywords.Length; i++)
                if (norm.Contains(DoneKeywords[i], StringComparison.Ordinal)) return AlarmVoiceCommand.Done;

            return AlarmVoiceCommand.None;
        }
    }
}
