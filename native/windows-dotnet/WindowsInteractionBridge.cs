using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

namespace DayRhythm
{
    internal sealed record QuickCaptureAction(string actionId, string text, long timestampMs)
    {
        public string kind => "capture_task";
        public string source => "hotkey";
    }

    internal sealed partial class MainForm
    {
        private const int DefaultShieldSnoozeMinutes = 30;
        private readonly GlobalHotkeyService _hotkeys = new();
        private readonly WindowsPresenceService _presence;
        private QuickCaptureForm _captureForm;
        private object _hotkeyStatus;
        private bool _appWebReady;

        private void InitializeWindowsInteractions()
        {
            _presence.Changed += OnPresenceChanged;
            _presence.Start();
        }

        private void DisposeWindowsInteractions()
        {
            _presence.Changed -= OnPresenceChanged;
            _presence.Dispose();
            _captureForm?.Dispose();
            _hotkeys.Dispose();
        }

        private void RegisterSavedHotkeys()
        {
            string[] combos = _settings?.Hotkeys is { Length: 4 } saved && Array.TrueForAll(saved, value => value != null && value.Length <= 48)
                ? saved : new[] { GlobalHotkeyService.DefaultCapture, "", "", "" };
            _hotkeyStatus = _hotkeys.Apply(Handle, combos, false, null);
        }

        private bool TryRouteHotkeys(string type, JsonElement message)
        {
            if (type == "quick-capture-ack")
            {
                if (message.TryGetProperty("actionId", out var id) && id.ValueKind == JsonValueKind.String
                    && Guid.TryParseExact(id.GetString(), "N", out _))
                    AcknowledgeQuickCapture(id.GetString());
                return true;
            }
            if (type != "set-hotkeys") return false;
            if (IsHandleCreated && !_isQuitting && message.TryGetProperty("hotkeys", out var config)
                && GlobalHotkeyService.TryReadConfig(config, out var combos))
            {
                _hotkeyStatus = _hotkeys.Apply(Handle, combos, true, selected =>
                {
                    _settings.Hotkeys = selected;
                    AppConfig.SaveSettings(_settings);
                });
                TryPostAppMessage(_hotkeyStatus);
            }
            return true;
        }

        private static bool TryReadSpircUid(JsonElement message, out string uid)
        {
            uid = "";
            if (!message.TryGetProperty("uid", out var value) || value.ValueKind != JsonValueKind.String) return false;
            uid = value.GetString();
            return uid.Length <= 128 && (uid == "" || !string.IsNullOrWhiteSpace(uid));
        }

        private CoreWebView2 GetReadyAppWebView()
        {
            if (!_appWebReady || _isQuitting || Disposing || IsDisposed) return null;
            var core = _webView?.CoreWebView2;
            return core != null && IsAppMessageSource(core.Source) ? core : null;
        }

        private bool TryPostAppMessage(object message)
        {
            try
            {
                if (GetReadyAppWebView() is not CoreWebView2 core) return false;
                core.PostWebMessageAsJson(JsonSerializer.Serialize(message));
                return true;
            }
            catch (Exception ex) when (ex is InvalidOperationException or COMException)
            {
                Debug.WriteLine("[MainForm] Bridge delivery failed: " + ex.Message);
                return false;
            }
        }

        private async Task<bool> TryDispatchAppEventAsync(string name, object detail)
        {
            try
            {
                if (GetReadyAppWebView() is not CoreWebView2 core) return false;
                string origin = JsonSerializer.Serialize(VirtualAppOrigin);
                string script = $"location.origin === {origin} && (window.dispatchEvent(new CustomEvent("
                    + $"{JsonSerializer.Serialize(name)}, {{ detail: {JsonSerializer.Serialize(detail)} }})), true)";
                return await core.ExecuteScriptAsync(script) == "true";
            }
            catch (Exception ex) when (ex is InvalidOperationException or COMException)
            {
                Debug.WriteLine("[MainForm] Event delivery failed: " + ex.Message);
                return false;
            }
        }

        private void PublishWindowsInteractions()
        {
            if (_hotkeyStatus != null) TryPostAppMessage(_hotkeyStatus);
            TryPostAppMessage(_presence.CreateEvent());
            foreach (var capture in _settings.PendingCaptures ?? Array.Empty<QuickCaptureAction>())
                if (capture != null) TryPostAppMessage(capture);
        }

        private bool SaveQuickCapture(string text)
        {
            var pending = _settings.PendingCaptures ?? Array.Empty<QuickCaptureAction>();
            if (pending.Length >= 64) return false;
            var capture = new QuickCaptureAction(Guid.NewGuid().ToString("N"), text, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
            _settings.PendingCaptures = [..pending, capture];
            if (!AppConfig.SaveSettings(_settings))
            {
                _settings.PendingCaptures = pending;
                return false;
            }
            TryPostAppMessage(capture);
            return true;
        }

        private void AcknowledgeQuickCapture(string actionId)
        {
            var pending = _settings.PendingCaptures ?? Array.Empty<QuickCaptureAction>();
            var remaining = Array.FindAll(pending, capture => capture?.actionId != actionId);
            if (remaining.Length == pending.Length) return;
            _settings.PendingCaptures = remaining;
            if (!AppConfig.SaveSettings(_settings)) _settings.PendingCaptures = pending;
        }

        private void OnPresenceChanged()
        {
            TryPostAppMessage(_presence.CreateEvent());
            _capsuleForm?.SetPresentationPrivacy(_presence.Presenting);
            if (_presence.Presenting || _presence.Locked) _captureForm?.Hide();
            ReconcileAlertPresence();
        }

        private void HandleGlobalHotkey(string slot)
        {
            if (_isQuitting || _presence?.Locked == true) return;
            switch (slot)
            {
                case "capture":
                    if (_presence?.Presenting == true) return;
                    if (_captureForm == null)
                    {
                        _captureForm = new QuickCaptureForm(SaveQuickCapture);
                        _captureForm.FormClosed += (_, _) => _captureForm = null;
                    }
                    _captureForm.Show();
                    _captureForm.Activate();
                    break;
                case "water":
                    _ = TryDispatchAppEventAsync("dayrhythm:water-confirmed", null);
                    break;
                case "focus":
                    _capsuleForm?.ToggleFocusFromHotkey();
                    break;
                case "shieldSnooze":
                    _screenShield.Snooze(DefaultShieldSnoozeMinutes);
                    break;
            }
        }
    }
}
