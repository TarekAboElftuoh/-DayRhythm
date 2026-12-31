using System;
using System.Linq;
using System.Text.Json.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;

namespace DayRhythm
{
    internal sealed class ScreenShieldManager : IDisposable
    {
        internal const int MaxSnoozeMinutes = 24 * 60;
        private const long MaxEpochMs = 253402300799999;

        internal sealed record Schedule(
            [property: JsonRequired, JsonPropertyName("enabled")] bool Enabled,
            [property: JsonRequired, JsonPropertyName("snoozeUntilEpochMs")] long SnoozeUntilEpochMs,
            [property: JsonRequired, JsonPropertyName("pcGrayscale")] bool PcGrayscale,
            [property: JsonRequired, JsonPropertyName("stages")] Stage[] Stages)
        {
            internal bool IsValid => SnoozeUntilEpochMs is >= 0 and <= MaxEpochMs &&
                Stages != null && Stages.All(stage => stage?.IsValid == true);
        }

        internal sealed record Stage(
            [property: JsonRequired, JsonPropertyName("stage")] int Number,
            [property: JsonRequired, JsonPropertyName("startEpochMs")] long StartEpochMs,
            [property: JsonRequired, JsonPropertyName("kelvin")] int Kelvin,
            [property: JsonRequired, JsonPropertyName("brightnessPct")] int BrightnessPct,
            [property: JsonRequired, JsonPropertyName("grayscale")] bool Grayscale,
            [property: JsonRequired, JsonPropertyName("extraDim")] bool ExtraDim)
        {
            internal bool IsValid => Number is >= 0 and <= 3 && StartEpochMs is >= 0 and <= MaxEpochMs &&
                Kelvin is >= 1000 and <= 6500 && BrightnessPct is >= 0 and <= 100;
        }

        private readonly record struct Effect(int Stage, int Kelvin, int Brightness, bool Grayscale);
        internal readonly record struct Status(bool HdrBypassed, string BrightnessMethod, int ActiveStage);
        private readonly ScreenShieldMagnifier _magnifier = new();
        private readonly ScreenShieldBrightness _brightness = new();
        private readonly Timer _timer = new() { Interval = 30_000 };
        private readonly Action<Action> _dispatch;
        private readonly object _gate = new();
        private Schedule _schedule;
        private long _nativeSnoozeUntil;
        private bool _savePending;
        private long _restoreThrough = -1;
        private Effect? _applied;
        private bool? _advancedColor;
        private bool _stopping;
        private bool _disposed;

        public ScreenShieldManager(Action<Action> dispatch)
        {
            _dispatch = dispatch;
            _brightness.Restore();
            var saved = ScreenShieldScheduleStore.Load();
            _schedule = saved?.Schedule;
            _nativeSnoozeUntil = saved?.NativeSnoozeUntil ?? 0;
            _timer.Tick += (_, _) => Evaluate();
            SystemEvents.PowerModeChanged += OnPowerModeChanged;
            SystemEvents.SessionSwitch += OnSessionSwitch;
            SystemEvents.DisplaySettingsChanged += OnDisplaySettingsChanged;
            SystemEvents.SessionEnding += OnSessionEnding;
            AppDomain.CurrentDomain.ProcessExit += OnProcessExit;
            Evaluate();
            _timer.Start();
        }

        public Status CurrentStatus { get; private set; } = new(false, "none", 0);
        public event Action StatusChanged;

        public void Sync(Schedule schedule)
        {
            if (schedule?.IsValid != true) return;
            if (_schedule == null || schedule.Enabled != _schedule.Enabled || schedule.PcGrayscale != _schedule.PcGrayscale ||
                schedule.SnoozeUntilEpochMs != _schedule.SnoozeUntilEpochMs || !schedule.Stages.SequenceEqual(_schedule.Stages))
                _savePending = true;
            if (schedule.SnoozeUntilEpochMs != (_schedule?.SnoozeUntilEpochMs ?? 0)) _nativeSnoozeUntil = 0;
            _schedule = schedule;
            SaveSchedule();
            Evaluate(reportStatus: true);
        }

        public void Snooze(int minutes)
        {
            if (minutes is < 1 or > MaxSnoozeMinutes) return;
            long until = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds() + minutes * 60_000L;
            if (until > _nativeSnoozeUntil)
            {
                _nativeSnoozeUntil = until;
                _savePending = true;
            }
            SaveSchedule();
            Evaluate();
        }

        private void SaveSchedule()
        {
            if (_savePending && _schedule != null)
                _savePending = !ScreenShieldScheduleStore.Save(new(_schedule, _nativeSnoozeUntil));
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

            // Use supplied timestamps through the forecast. Beyond it, repeat the last local time for each stage.
            if (latest == null || schedule.Stages.Any(stage => stage.StartEpochMs > now)) return latest;
            var localNow = DateTimeOffset.FromUnixTimeMilliseconds(now).LocalDateTime;
            foreach (var stage in schedule.Stages.Where(stage => stage.StartEpochMs > 0)
                .GroupBy(stage => stage.Number).Select(group => group.MaxBy(stage => stage.StartEpochMs)))
            {
                var localStart = DateTimeOffset.FromUnixTimeMilliseconds(stage.StartEpochMs).LocalDateTime;
                var repeat = localNow.Date + localStart.TimeOfDay;
                if (repeat > localNow) repeat = repeat.AddDays(-1);
                if (repeat.Date <= localStart.Date) continue;
                long repeatedStart = new DateTimeOffset(repeat).ToUnixTimeMilliseconds();
                if (repeatedStart <= now && repeatedStart >= latest.StartEpochMs)
                    latest = stage with { StartEpochMs = repeatedStart };
            }
            return latest;
        }

        private void Evaluate(bool force = false, bool reportStatus = false)
        {
            var previous = CurrentStatus;
            lock (_gate)
            {
                if (_stopping) return;
                CurrentStatus = ApplyCurrentStage(force);
            }
            if (reportStatus || CurrentStatus != previous) StatusChanged?.Invoke();
        }

        private Status ApplyCurrentStage(bool force)
        {
            long now = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
            var stage = FindStage(_schedule, now);
            if (stage == null || stage.Number == 0 || stage.StartEpochMs <= _restoreThrough ||
                now < Math.Max(_schedule.SnoozeUntilEpochMs, _nativeSnoozeUntil))
            {
                _magnifier.Reset();
                _applied = null;
                _brightness.Restore();
                return new(false, "none", 0);
            }

            var effect = new Effect(stage.Number, stage.Kelvin, Math.Clamp(stage.BrightnessPct, 15, 100),
                _schedule.PcGrayscale && stage.Grayscale);
            bool? advancedColor = _magnifier.IsHdrOrAdvancedColorEnabled();
            if (!force && _applied == effect && _advancedColor == advancedColor)
            {
                if (effect.Brightness == 100) _brightness.Restore();
                return CurrentStatus;
            }

            bool hardwareSupported = _brightness.Apply(effect.Brightness);
            // The software dim covers every screen, so undo a partial hardware dim first. HDR can block software.
            if (!hardwareSupported && advancedColor != true) _brightness.Restore();
            float softwareDim = hardwareSupported ? 1f :
                Math.Clamp(effect.Brightness / 100f, 0.35f, 1f);
            bool softwareApplied = _magnifier.Apply(effect.Kelvin, softwareDim, effect.Grayscale);
            _applied = effect;
            _advancedColor = advancedColor;
            string method = hardwareSupported && effect.Brightness < 100 ? "hardware" :
                softwareApplied && softwareDim < 1f ? "software" : "none";
            return new(_magnifier.HdrBypassed, method, effect.Stage);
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

        // Restore without latching: the user can cancel the shutdown, and the next tick dims again.
        private void OnSessionEnding(object sender, SessionEndingEventArgs e)
        {
            lock (_gate)
            {
                _magnifier.Reset();
                _applied = null;
                _brightness.Restore();
            }
        }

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
