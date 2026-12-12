import React from 'react';
import { PictureInPicture2 } from 'lucide-react';
import type { WindowsWinPrefsDetail } from '../../services/nativeBridgeTypes';
import type { CapsulePrefs } from '../FloatingPiPCapsule';
import { CAPSULE_PREFS_EVENT, CAPSULE_PREFS_KEY } from '../pip/types';
import { GlassButton } from '../ui/GlassButton';
import { GlassSwitch } from '../ui/GlassSwitch';
import { MotionMaxScope } from '../ui/MotionMaxScope';
import { PillGroup } from '../ui/scrub/PillGroup';
import { SettingsGroup, SettingsRow } from '../ui/SettingsGroup';
import { postShowNativeCapsule, type WindowsPrefKey } from './useWindowsPrefs';

interface CapsuleSettingsCardProps {
  isNativeWindowsExe: boolean;
  capsulePrefs: CapsulePrefs;
  updateCapsule: (patch: Partial<CapsulePrefs>) => void;
  winPrefs: WindowsWinPrefsDetail;
  setWinPref: (key: WindowsPrefKey, enabled: boolean) => void;
  capsuleHidden?: boolean;
}

/** PC Mode · الكبسولة group: desktop visibility, orientation, size, and glass shimmer. */
export const CapsuleSettingsCard: React.FC<CapsuleSettingsCardProps> = ({
  isNativeWindowsExe,
  capsulePrefs,
  updateCapsule,
  winPrefs,
  setWinPref,
  capsuleHidden = false,
}) => {
  // Local copy so pill highlights respond immediately even before parent props re-render.
  const [localPrefs, setLocalPrefs] = React.useState<CapsulePrefs>(capsulePrefs);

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

  const hasModernWinPrefs = typeof winPrefs.capsuleShimmer === 'boolean';

  return (
    <MotionMaxScope>
      <SettingsGroup title="الكبسولة" Icon={PictureInPicture2}>
        {isNativeWindowsExe && (
          hasModernWinPrefs && typeof winPrefs.capsuleVisible === 'boolean' ? (
            <SettingsRow
              id="win-capsule-visible-label"
              label="إظهار على سطح المكتب"
              hint="تختفي الكبسولة تلقائياً أثناء العرض التقديمي"
            >
              <GlassSwitch
                checked={winPrefs.capsuleVisible}
                ariaLabelledBy="win-capsule-visible-label"
                onChange={(checked) => setWinPref('capsuleVisible', checked)}
              />
            </SettingsRow>
          ) : (
            <SettingsRow
              label="إظهار على سطح المكتب"
              hint={
                capsuleHidden
                  ? 'الكبسولة مخفية حالياً — اضغط «إظهار الآن» لإرجاعها'
                  : 'تختفي الكبسولة تلقائياً أثناء العرض التقديمي'
              }
            >
              <GlassButton
                variant="primary"
                size="md"
                onClick={postShowNativeCapsule}
                className="shrink-0 text-xs font-bold"
              >
                <PictureInPicture2 strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
                <span>إظهار الآن</span>
              </GlassButton>
            </SettingsRow>
          )
        )}

        <SettingsRow label="الاتجاه" stacked>
          <PillGroup
            layoutId="overlay-capsule-orientation"
            label="الاتجاه"
            options={[
              { id: 'horizontal', label: 'أفقي' },
              { id: 'vertical', label: 'رأسي' },
            ] as const}
            value={localPrefs.orientation}
            onChange={(id) => applyPrefs({ orientation: id })}
          />
        </SettingsRow>

        <SettingsRow label="الحجم" stacked>
          <PillGroup
            layoutId="overlay-capsule-size"
            label="الحجم"
            options={[
              { id: 'sm', label: 'صغير' },
              { id: 'md', label: 'متوسط' },
              { id: 'lg', label: 'كبير' },
            ] as const}
            value={localPrefs.size}
            onChange={(id) => applyPrefs({ size: id })}
          />
        </SettingsRow>

        {hasModernWinPrefs && (
          <SettingsRow
            id="win-capsule-shimmer-label"
            label="اللمعان الزجاجي"
            hint="وميض ضوئي هادئ على حافة الكبسولة"
          >
            <GlassSwitch
              checked={winPrefs.capsuleShimmer!}
              ariaLabelledBy="win-capsule-shimmer-label"
              onChange={(checked) => setWinPref('capsuleShimmer', checked)}
            />
          </SettingsRow>
        )}

        {!isNativeWindowsExe && (
          <div className="py-2.5 text-xs text-[var(--text-muted)]">
            تختفي الكبسولة تلقائياً أثناء العرض التقديمي
          </div>
        )}
      </SettingsGroup>
    </MotionMaxScope>
  );
};
