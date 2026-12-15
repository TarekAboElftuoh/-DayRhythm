using System;
using System.Text.Json.Serialization;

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
        [JsonIgnore(Condition = JsonIgnoreCondition.WhenWritingNull)]
        public long? earliestSafeDoseAtMs { get; set; }
        public bool isContinuous { get; set; }
        public int durationSeconds { get; set; } = 300;
        public int snoozeMinutes { get; set; } = 5;
        public int cupSizeMl { get; set; } = 177;
        public string habitId { get; set; } = "";
        // Completion ids: "done" hands the whole payload back so the web completes the right item.
        public string dayTaskId { get; set; } = "";
        public string taskId { get; set; } = "";
        public string taskListId { get; set; } = "";
        public string blockId { get; set; } = "";
        public string soundFamily { get; set; } = "";
        public bool muted { get; set; }
        public string theme { get; set; } = "";

        private const long MaxJsEpochMs = 8_640_000_000_000_000L;

        internal string CardRef => string.IsNullOrEmpty(occurrenceKey) ? id ?? "" : occurrenceKey;
        internal bool IsMedicationAlert => isMedication || category == "medication";
        internal bool IsSafetyAlert => IsMedicationAlert || category is "prayer" or "adhan" || soundFamily is "prayer" or "fajr";

        internal NativeAlertPayload ForAlertWebView(bool maskPrivateText)
        {
            if (!isMedication || earliestSafeDoseAtMs is null or <= 0 or > MaxJsEpochMs)
            {
                earliestSafeDoseAtMs = null;
            }
            if (!maskPrivateText) return this;
            var masked = (NativeAlertPayload)MemberwiseClone();
            masked.title = IsMedicationAlert ? "تذكير الدواء" : "موعد الصلاة";
            masked.description = "";
            masked.sourceLabel = "إيقاع اليوم";
            masked.emoji = "";
            return masked;
        }

        /// <summary>Is a close request about this card? An empty ref never matches.</summary>
        public bool Matches(string cardRef) =>
            !string.IsNullOrEmpty(cardRef)
            && string.Equals(cardRef, CardRef, StringComparison.Ordinal);
    }
}
