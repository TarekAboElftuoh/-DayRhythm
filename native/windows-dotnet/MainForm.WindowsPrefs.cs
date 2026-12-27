using System.Text.Json;

namespace DayRhythm
{
    internal sealed partial class MainForm
    {
        private bool TryRouteWindowsPref(string type, JsonElement message)
        {
            if (type != "set-win-pref") return false;
            if (!message.TryGetProperty("key", out var keyEl) || keyEl.ValueKind != JsonValueKind.String
                || !message.TryGetProperty("enabled", out var onEl)
                || onEl.ValueKind is not (JsonValueKind.True or JsonValueKind.False)) return true;
            string key = keyEl.GetString();
            bool enabled = onEl.GetBoolean();
            RunOnUi(() => ApplyWindowsPref(key, enabled));
            return true;
        }

        private void ApplyWindowsPref(string key, bool enabled)
        {
            switch (key)
            {
                // Change handlers save and publish once. Echo the current state for a no-op.
                case "capsuleShimmer":
                    if (_settings.CapsuleShimmerEnabled == enabled) break;
                    if (_capsuleForm != null) { _capsuleForm.SetShimmer(enabled); return; }
                    _settings.CapsuleShimmerEnabled = enabled;
                    AppConfig.SaveSettings(_settings);
                    break;
                case "capsuleVisible":
                    if (_capsuleMenuItem == null || _capsuleMenuItem.Checked == enabled) break;
                    _capsuleMenuItem.Checked = enabled;
                    return;
                case "secondaryAlerts":
                    if (_secondaryScreenMenuItem == null || _secondaryScreenMenuItem.Checked == enabled) break;
                    _secondaryScreenMenuItem.Checked = enabled;
                    return;
                default: return;
            }
            PushWindowsPrefsToWeb();
        }

        private void PushWindowsPrefsToWeb()
        {
            string auto = _settings.AutoLaunch ? "true" : "false";
            string detail = JsonSerializer.Serialize(new
            {
                autoLaunch = _settings.AutoLaunch,
                capsuleVisible = _settings.ShowDesktopCapsule,
                capsuleShimmer = _settings.CapsuleShimmerEnabled,
                secondaryAlerts = _settings.AlertsOnSecondaryScreen,
            });
            DispatchToWeb($"window.__drWinAutoLaunch={auto};window.dispatchEvent(new CustomEvent('dayrhythm:win-prefs',{{detail:{detail}}}));");
        }
    }
}
