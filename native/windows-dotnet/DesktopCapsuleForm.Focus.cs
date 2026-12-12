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

        internal event Action<object> FocusActionRequested;
        private bool _presentationPrivacy;

        internal void SetPresentationPrivacy(bool enabled)
        {
            if (enabled == _presentationPrivacy) return;
            _presentationPrivacy = enabled;
            if (enabled)
            {
                _contextMenu?.Close();
                Hide();
            }
            else ShowFloating();
        }

        internal void ToggleFocusFromHotkey()
        {
            if (_lastPayload.focusSession is not JsonElement session || session.ValueKind != JsonValueKind.Object) return;
            string sessionId = ReadFocusString(session, "id");
            string phase = ReadFocusString(session, "phase");
            if (sessionId == null || phase is not ("running" or "paused")) return;
            string action = phase == "running" ? "focus_pause" : "focus_resume";
            FocusActionRequested?.Invoke(new { action, actionId = Guid.NewGuid().ToString("N"), sessionId });
        }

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

            FocusActionRequested?.Invoke(new { action, actionId, sessionId });
            return true;
        }

        private static string ReadFocusString(JsonElement obj, string name) =>
            obj.TryGetProperty(name, out JsonElement value) && value.ValueKind == JsonValueKind.String
                && value.GetString() is { Length: > 0 and <= MaxFocusIdLength } text
                ? text
                : null;
    }
}
