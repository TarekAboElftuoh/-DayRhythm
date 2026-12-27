using System;
using System.Windows.Forms;

namespace DayRhythm
{
    internal sealed partial class CapsuleStatePayload
    {
        public bool shimmerEnabled { get; set; } = true;
    }

    internal sealed partial class DesktopCapsuleForm
    {
        internal event Action ShimmerChanged;
        private ToolStripMenuItem _shimmerItem;

        private ToolStripMenuItem CreateShimmerItem() =>
            _shimmerItem = CreateMenuItem("اللمعان الزجاجي", (_, __) => SetShimmer(!_settings.CapsuleShimmerEnabled));

        internal void SetShimmer(bool enabled)
        {
            if (_settings.CapsuleShimmerEnabled == enabled) return;
            _settings.CapsuleShimmerEnabled = enabled;
            AppConfig.SaveSettings(_settings);
            SyncMenuCheckmarks();
            PushStateToWeb();
            ShimmerChanged?.Invoke();
        }

        // UpdateState() replaces the whole payload, so device-local prefs are stamped on every push.
        private void StampLocalPrefs()
        {
            _lastPayload.orientation = _isVertical ? "vertical" : "horizontal";
            _lastPayload.size = _sizeMode;
            _lastPayload.shimmerEnabled = _settings.CapsuleShimmerEnabled;
        }
    }
}
