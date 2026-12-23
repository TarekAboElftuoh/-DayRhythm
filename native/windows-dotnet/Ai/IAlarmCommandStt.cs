using System;
using System.Text;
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
        private static readonly (AlarmVoiceCommand Command, string[] Phrases)[] Commands =
        {
            (AlarmVoiceCommand.Snooze, Normalized(
                "تأجيل", "أجل", "أجله", "أجلها", "غفوة", "شوية", "كمان", "snooze")),
            (AlarmVoiceCommand.Dismiss, Normalized(
                "إيقاف", "وقف", "وقفه", "أوقف", "أوقفه", "اقفل", "اقفله", "قفل", "اسكت", "إلغاء", "stop", "dismiss")),
            (AlarmVoiceCommand.Done, Normalized(
                "خلصت", "خلصتها", "خلصته", "عملتها", "شربت", "شربتها", "شربته", "صحيت", "تم", "done")),
        };

        // Any of these rejects the whole utterance: negation or a question.
        private static readonly string[] Blockers = Normalized(
            "مش", "مو", "ما", "لا", "لم", "لن", "لسه", "لسا", "بلاش", "not", "no", "don't", "dont",
            "هل", "ليه", "امتى", "ازاي");

        internal static AlarmVoiceCommand MatchTranscript(string transcript)
        {
            if (string.IsNullOrWhiteSpace(transcript)) return AlarmVoiceCommand.None;
            if (transcript.IndexOfAny(new[] { '?', '؟' }) >= 0) return AlarmVoiceCommand.None;

            string norm = Normalize(transcript);
            foreach (string word in norm.Split(' ', StringSplitOptions.RemoveEmptyEntries))
            {
                // Egyptian joined negation: ما...ش (e.g. ماخلصتش).
                bool joinedNegation = word.Length > 3 &&
                    word.StartsWith("ما", StringComparison.Ordinal) &&
                    word.EndsWith("ش", StringComparison.Ordinal);
                if (joinedNegation || Array.IndexOf(Blockers, word) >= 0) return AlarmVoiceCommand.None;
            }

            string padded = " " + norm + " ";
            AlarmVoiceCommand match = AlarmVoiceCommand.None;
            foreach (var (command, phrases) in Commands)
            {
                foreach (string phrase in phrases)
                {
                    if (!padded.Contains(" " + phrase + " ", StringComparison.Ordinal)) continue;
                    // Two different commands in one utterance is ambiguous.
                    if (match != AlarmVoiceCommand.None) return AlarmVoiceCommand.None;
                    match = command;
                    break;
                }
            }
            return match;
        }

        private static string[] Normalized(params string[] phrases) =>
            Array.ConvertAll(phrases, Normalize);

        /// <summary>Lowercase, unify Arabic letter forms, drop diacritics, single-space words.</summary>
        private static string Normalize(string text)
        {
            var sb = new StringBuilder(text.Length);
            foreach (char raw in text.ToLowerInvariant())
            {
                // Tashkeel, dagger alef, tatweel and apostrophes vanish without splitting a word.
                if ((raw >= '\u064B' && raw <= '\u065F') || raw == '\u0670' || raw == '\u0640' ||
                    raw == '\'' || raw == '\u2019') continue;
                char c = raw switch
                {
                    'أ' or 'إ' or 'آ' => 'ا',
                    'ة' => 'ه',
                    'ى' => 'ي',
                    _ => raw,
                };
                if (char.IsLetterOrDigit(c)) sb.Append(c);
                else if (sb.Length > 0 && sb[sb.Length - 1] != ' ') sb.Append(' ');
            }
            return sb.ToString().TrimEnd();
        }
    }
}
