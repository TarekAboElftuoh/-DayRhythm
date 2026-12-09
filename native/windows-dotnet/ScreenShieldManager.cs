using System;
using System.Linq;
using System.Text.Json.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

namespace DayRhythm
{
    internal sealed class ScreenShieldManager : IDisposable
    {
        internal sealed record Schedule(
            [property: JsonRequired, JsonPropertyName("enabled")] bool Enabled,
            [property: JsonRequired, JsonPropertyName("snoozeUntilEpochMs")] long SnoozeUntilEpochMs,
            [property: JsonRequired, JsonPropertyName("pcGrayscale")] bool PcGrayscale,
            [property: JsonRequired, JsonPropertyName("stages")] Stage[] Stages);

        internal sealed record Stage(
            [property: JsonRequired, JsonPropertyName("stage")] int Number,
            [property: JsonRequired, JsonPropertyName("startEpochMs")] long StartEpochMs,
            [property: JsonRequired, JsonPropertyName("kelvin")] int Kelvin,
            [property: JsonRequired, JsonPropertyName("brightnessPct")] int BrightnessPct,
            [property: JsonRequired, JsonPropertyName("grayscale")] bool Grayscale,
            [property: JsonRequired, JsonPropertyName("extraDim")] bool ExtraDim)
        {
            internal bool IsValid => Number is >= 0 and <= 3 && StartEpochMs >= 0 &&
                Kelvin is >= 1000 and <= 6500 && BrightnessPct is >= 0 and <= 100;
        }

        private readonly record struct Effect(int Stage, int Kelvin, int Brightness, bool Grayscale);
        private readonly ScreenShieldMagnifier _magnifier = new();
        private readonly ScreenShieldBrightness _brightness = new();
        private readonly Timer _timer = new() { Interval = 30_000 };
        private readonly Action<Action> _dispatch;
        private readonly object _gate = new();
        private Schedule _schedule;
        private long _nativeSnoozeUntil;
        private long _restoreThrough = -1;
        private Effect? _applied;
        private bool? _advancedColor;
        private bool _stopping;
        private bool _disposed;

        public ScreenShieldManager(Action<Action> dispatch)
        {
            _dispatch = dispatch;
            _brightness.Restore();
            _timer.Tick += (_, _) => Evaluate();
            SystemEvents.PowerModeChanged += OnPowerModeChanged;
            SystemEvents.SessionSwitch += OnSessionSwitch;
            SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged;
            SystemEvents.SessionEnding += OnSessionEnding;
            AppDomain.CurrentDomain.ProcessExit += OnProcessExit;
            _timer.Start();
        }

        public bool HdrBypassed => _magnifier.HdrBypassed;

        public void Sync(Schedule schedule)
        {
            if (schedule?.Stages == null || schedule.SnoozeUntilEpochMs < 0 ||
                schedule.Stages.Any(stage => stage == null || !stage.IsValid)) return;
            if (schedule.SnoozeUntilEpochMs != (_schedule?.SnoozeUntilEpochMs ?? 0)) _nativeSnoozeUntil = 0;
            _schedule = schedule;
            Evaluate();
        }

        public void Snooze(int minutes)
        {
            if (minutes <= 0) return;
            long until = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + minutes * 60_000L;
            _nativeSnoozeUntil = Math.Max(_nativeSnoozeUntil, until);
            Evaluate();
        }

        public void RestoreColors()
        {
            // Keep the current stage suspended across identical WebView sync messages.
            var stage = FindStage(_schedule, DateTimeOffset.UtcNow.ToUnixTimeMilliseconds());
            if (stage != null) _restoreThrough = stage.StartEpochMs;
            Evaluate();
        }

        internal static Stage FindStage(Schedule schedule, long now)
        {
            if (schedule?.Enabled != true) return null;
            Stage latest = null;
            foreach (var stage in schedule.Stages)
            {
                if (stage.StartEpochMs <= now && (latest == null || stage.StartEpochMs >= latest.StartEpochMs))
                    latest = stage;
            }
            return latest;
        }

        private void Evaluate(bool force = false)
        {
            lock (_gate)
            {
                if (_stopping) return;
                long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
                var stage = FindStage(_schedule, now);
                if (stage == null || stage.Number == 0 || stage.StartEpochMs <= _restoreThrough ||
                    now < Math.Max(_schedule.SnoozeUntilEpochMs, _nativeSnoozeUntil))
                {
                    _magnifier.Reset();
                    _applied = null;
                    _brightness.Restore();
                    return;
                }

                var effect = new Effect(stage.Number, stage.Kelvin,
                    Math.Clamp(stage.BrightnessPct, 15, 100),
                    _schedule.PcGrayscale && stage.Grayscale);
                bool? advancedColor = _magnifier.IsHdrOrAdvancedColorEnabled();
                if (!force && _applied == effect && _advancedColor == advancedColor)
                {
                    if (effect.Brightness == 100) _brightness.Restore();
                    return;
                }

                bool hardwareSupported = _brightness.Apply(effect.Brightness);
                float softwareDim = (hardwareSupported || _brightness.HasChanges) ? 1f :
                    Math.Clamp(effect.Brightness / 100f, 0.35f, 1f);
                _magnifier.Apply(effect.Kelvin, softwareDim, effect.Grayscale);
                _applied = effect;
                _advancedColor = advancedColor;
            }
        }

        private void OnPowerModeChanged(object sender, PowerModeChangedEventArgs e)
        {
            if (e.Mode == PowerModes.Resume) RequestRefresh();
        }

        private void OnSessionSwitch(object sender, SessionSwitchEventArgs e)
        {
            if (e.Reason == SessionSwitchReason.SessionUnlock) RequestRefresh();
        }

        private void OnDisplaySettingsChanged(object sender, EventArgs e) => RequestRefresh();
        private void RequestRefresh() => _dispatch(() => Evaluate(force: true));

        private void OnSessionEnding(object sender, SessionEndingEventArgs e) => StopEffects();
        private void OnProcessExit(object sender, EventArgs e) => StopEffects();

        private void StopEffects()
        {
            lock (_gate)
            {
                _stopping = true;
                _magnifier.Dispose();
                _brightness.Restore();
            }
        }

        public void Dispose()
        {
            if (_disposed) return;
            _disposed = true;
            _timer.Dispose();
            SystemEvents.PowerModeChanged -= OnPowerModeChanged;
            SystemEvents.SessionSwitch -= OnSessionSwitch;
            SystemEvents.DisplaySettingsChanged -= OnDisplaySettingsChanged;
            SystemEvents.SessionEnding -= OnSessionEnding;
            StopEffects();
            if (!_brightness.HasChanges) AppDomain.CurrentDomain.ProcessExit -= OnProcessExit;
        }
    }
}
