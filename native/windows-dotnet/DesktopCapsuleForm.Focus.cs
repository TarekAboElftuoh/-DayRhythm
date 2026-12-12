using System;
using System.Text.Json;

namespace DayRhythm
{
    internal sealed partial class CapsuleStatePayload
    {
        // 1A0 FocusSession, forwarded verbatim so field names and null endsAtMs survive the round trip.
        public JsonElement? focusSession { get; set; }
    }

    internal sealed partial class DesktopCapsuleForm
    {
        private const int MaxFocusIdLength = 128;

        /// <summary>Raised with NativeFocusAction JSON after the capsule request passes validation.</summary>
        internal event Action<string> FocusActionRequested;

        private bool TryHandleFocusMessage(string type, JsonElement msg)
        {
            if (type != "capsule-focus-action") return false;

            string action = ReadFocusString(msg, "action");
            string actionId = ReadFocusString(msg, "actionId");
            string sessionId = ReadFocusString(msg, "sessionId");
            if (action is not ("focus_pause" or "focus_resume" or "focus_extend_5" or "focus_complete")) return true;
            if (actionId == null || sessionId == null) return true;

            // Fail closed: only the live session the host last forwarded can be controlled.
            if (_lastPayload.focusSession is not JsonElement session || session.ValueKind != JsonValueKind.Object) return true;
            if (ReadFocusString(session, "id") != sessionId) return true;
            if (ReadFocusString(session, "phase") is not ("running" or "paused")) return true;

            FocusActionRequested?.Invoke(JsonSerializer.Serialize(new { action, actionId, sessionId }));
            return true;
        }

        private static string ReadFocusString(JsonElement obj, string name) =>
            obj.TryGetProperty(name, out JsonElement value) && value.ValueKind == JsonValueKind.String
                && value.GetString() is { Length: > 0 and <= MaxFocusIdLength } text
                ? text
                : null;
    }
}
