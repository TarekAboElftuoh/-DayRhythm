import React from 'react';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { PictureInPicture2, Play } from 'lucide-react';
import type { CapsulePrefs } from '../FloatingPiPCapsule';
import { CAPSULE_PREFS_EVENT, CAPSULE_PREFS_KEY, CAPSULE_SOUND_OPTIONS } from '../pip/types';
import {
  getDesktopVolume,
  isNativeAndroidRuntime,
  previewFamilyBurst,
  setDesktopVolume,
} from '../../engines/audio/tones';
import { GlassButton } from '../ui/GlassButton';
import { PillGroup } from '../ui/scrub/PillGroup';
import { ScrubTrack } from '../ui/scrub/ScrubTrack';
import { haptic } from '../../services/hapticBridge';

/** Auditions the automatic sound; silent stays silent. */
function previewCapsuleSound(soundKey: string): void {
  if (soundKey === 'none') return;
  previewFamilyBurst('general');
}

export const CapsuleSettingsCard: React.FC<{
  isNativeWindowsExe: boolean;
  webviewBridge?: { postMessage?: (msg: string) => void };
  capsulePrefs: CapsulePrefs;
  updateCapsule: (patch: Partial<CapsulePrefs>) => void;
  capsuleHidden?: boolean;
}> = ({ isNativeWindowsExe, webviewBridge, capsulePrefs, updateCapsule, capsuleHidden }) => {
  // Local copy so highlights respond on click even if the parent's prop is stale.
  const [localPrefs, setLocalPrefs] = React.useState<CapsulePrefs>(capsulePrefs);
  const [desktopVolume, setDesktopVolumeState] = React.useState<number>(getDesktopVolume);

  React.useEffect(() => {
    setLocalPrefs((prev) => ({ ...prev, ...capsulePrefs }));
  }, [capsulePrefs]);

  const applyPrefs = (patch: Partial<CapsulePrefs>) => {
    const next: CapsulePrefs = { ...localPrefs, ...patch };
    setLocalPrefs(next);
    try {
      window.localStorage.setItem(CAPSULE_PREFS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failure
    }
    window.dispatchEvent(new CustomEvent(CAPSULE_PREFS_EVENT, { detail: next }));
    updateCapsule(patch);
  };

  return (
    <MotionMaxScope>
        {/* Card 1: Desktop Capsule Shape & Size */}
        <section className="glass-card rounded-2xl border p-4 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-white">كبسولة سطح المكتب</h2>
              <p className="text-xs text-zinc-400 mt-0.5">
                {capsuleHidden
                  ? 'الكبسولة مخفية حالياً — اضغط «إظهار الآن» لإرجاعها'
                  : 'تعرض الإيموجي والعدّاد التنازلي للمهمة والماء بوضوح بدون إزعاج'}
              </p>
            </div>
            {isNativeWindowsExe && (
              <GlassButton
                variant="primary"
                size="md"
                onClick={() => {
                  try {
                    webviewBridge?.postMessage?.(JSON.stringify({ type: 'show-native-capsule' }));
                  } catch {
                    // ignore
                  }
                }}
                className="shrink-0 text-xs font-bold"
              >
                <PictureInPicture2 strokeWidth={1.75} className="w-4 h-4" />
                <span>إظهار الآن</span>
              </GlassButton>
            )}
          </div>

          <div className="space-y-3 pt-1">
            <div className="space-y-1.5">
              <div className="text-xs text-zinc-400">الاتجاه</div>
              <PillGroup
                layoutId="overlay-capsule-orientation" label="الاتجاه"
                options={[{ id: 'horizontal', label: 'عرضي (أفقي)' }, { id: 'vertical', label: 'طولي (رأسي)' }] as const}
                value={localPrefs.orientation}
                onChange={(id) => applyPrefs({ orientation: id })}
              />
            </div>

            <div className="space-y-1.5">
              <div className="text-xs text-zinc-400">الحجم</div>
              <PillGroup
                layoutId="overlay-capsule-size" label="الحجم"
                options={[{ id: 'sm', label: 'صغير' }, { id: 'md', label: 'متوسط' }, { id: 'lg', label: 'كبير' }] as const}
                value={localPrefs.size}
                onChange={(id) => applyPrefs({ size: id })}
              />
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs text-zinc-400">صوت التنبيه</div>
                <GlassButton
                  size="sm"
                  aria-label="معاينة الصوت"
                  onClick={() => previewCapsuleSound(localPrefs.soundKey ?? 'default')}
                  className="text-xs font-semibold"
                >
                  <Play strokeWidth={1.75} className="w-3.5 h-3.5" />
                  <span>معاينة</span>
                </GlassButton>
              </div>
              <PillGroup
                layoutId="overlay-capsule-sound" label="صوت التنبيه"
                options={CAPSULE_SOUND_OPTIONS.map((o) => ({ id: o.key, label: o.label }))}
                value={localPrefs.soundKey ?? 'default'}
                onChange={(id) => applyPrefs({ soundKey: id })}
              />
            </div>

            {!isNativeAndroidRuntime() && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="capsule-desktop-volume" className="text-xs text-zinc-400">
                    مستوى الصوت (سطح المكتب)
                  </label>
                  <span dir="ltr" className="text-xs font-bold text-zinc-300">
                    {Math.round(desktopVolume * 100)}%
                  </span>
                </div>
                <ScrubTrack
                  value={Math.round(desktopVolume * 100)} min={0} max={150} step={5}
                  onChange={(pct) => { haptic('tick'); const v = pct / 100; setDesktopVolumeState(v); setDesktopVolume(v); }}
                  aria-label="مستوى الصوت (سطح المكتب)"
                  className="relative h-8 w-full rounded-full"
                >
                  <span
                    className="pointer-events-none absolute inset-y-0 start-0 rounded-full bg-[var(--dr-aqua)]/25"
                    style={{ width: `${(Math.round(desktopVolume * 100) / 150) * 100}%` }}
                  />
                </ScrubTrack>
              </div>
            )}
          </div>
        </section>

    </MotionMaxScope>
  );
};
