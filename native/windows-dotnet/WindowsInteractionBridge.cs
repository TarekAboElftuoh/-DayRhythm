using System;
using System.Diagnostics;
using System.Runtime.InteropServices;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.Web.WebView2.Core;

namespace DayRhythm
{
    internal sealed partial class MainForm
    {
        private const int DefaultShieldSnoozeMinutes = 30;
        private readonly WindowsPresenceService _presence;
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
            TryPostAppMessage(_presence.CreateEvent());
        }

        private void OnPresenceChanged()
        {
            TryPostAppMessage(_presence.CreateEvent());
            _capsuleForm?.SetPresentationPrivacy(_presence.Presenting);
            ReconcileAlertPresence();
        }
    }
}
