using System;

namespace DayRhythm
{
    internal sealed class NativeAlertPayload
    {
        public string id { get; set; } = "";
        /// <summary>Exact web occurrenceKey; "done" always passes it back so the web never guesses.</summary>
        public string occurrenceKey { get; set; } = "";
        public string emoji { get; set; } = "🔔";
        public string title { get; set; } = "";
        public string description { get; set; } = "";
        public string sourceLabel { get; set; } = "تنبيه إيقاع اليوم";
        public string time12h { get; set; } = "";
        public string category { get; set; } = "general";
        public bool isHydration { get; set; }
        public bool isMedication { get; set; }
        public string medicationId { get; set; } = "";
        public string medicationDoseTime24 { get; set; } = "";
        public bool isContinuous { get; set; }
        public int durationSeconds { get; set; } = 300;
        public int snoozeMinutes { get; set; } = 5;
        public int cupSizeMl { get; set; } = 177;
        // Sun-habit fusion (optional): preserved end-to-end so the secondary screen can render the fused card.
        public string secondaryEmoji { get; set; } = "";
        public string primaryColorHex { get; set; } = "";
        public string secondaryColorHex { get; set; } = "";
        public string fusedDescriptionAr { get; set; } = "";
        public string habitId { get; set; } = "";
        // Completion ids: "done" hands the whole payload back so the web completes the right item.
        public string dayTaskId { get; set; } = "";
        public string taskId { get; set; } = "";
        public string taskListId { get; set; } = "";
        public string blockId { get; set; } = "";
        public string soundFamily { get; set; } = "";
        public bool muted { get; set; }

        /// <summary>Is a close request about this card? An empty ref never matches.</summary>
        public bool Matches(string cardRef) =>
            !string.IsNullOrEmpty(cardRef)
            && string.Equals(cardRef, string.IsNullOrEmpty(occurrenceKey) ? id : occurrenceKey, StringComparison.Ordinal);
    }
}
