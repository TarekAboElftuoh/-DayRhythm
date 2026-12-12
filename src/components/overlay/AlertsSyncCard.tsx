import React from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { BellRing, Play } from 'lucide-react';
import type { QuietModeType } from '../../types/dayrhythm';
import { QUIET_MODE_LABELS } from '../../engines/i18n';
import {
  getDesktopVolume,
  previewFamilyBurst,
  setDesktopVolume,
} from '../../engines/audio/tones';
import { haptic } from '../../services/hapticBridge';
import type { CapsulePrefs } from '../FloatingPiPCapsule';
import { CAPSULE_PREFS_EVENT, CAPSULE_PREFS_KEY, CAPSULE_SOUND_OPTIONS } from '../pip/types';
import { GlassButton } from '../ui/GlassButton';
import { GlassSwitch } from '../ui/GlassSwitch';
import { PillGroup } from '../ui/scrub/PillGroup';
import { RangeScrub } from '../ui/scrub/RangeScrub';
import { SettingsGroup, SettingsRow } from '../ui/SettingsGroup';

interface AlertsSyncCardProps {
  capsulePrefs: CapsulePrefs;
  updateCapsule: (patch: Partial<CapsulePrefs>) => void;
  quietMode: QuietModeType;
  stealthAudioOnly: boolean;
  onToggleStealthAudioOnly: () => void;
  secondaryAlerts?: boolean;
  onToggleSecondaryAlerts?: (enabled: boolean) => void;
  alarmRinging: boolean;
  onTriggerRing: () => void;
  onDismissTwoWay: () => void;
}

/** PC Mode · الصوت والتنبيهات group: capsule sound, desktop volume, stealth audio, second screen, and synced ring test. */
export const AlertsSyncCard: React.FC<AlertsSyncCardProps> = ({
  capsulePrefs,
  updateCapsule,
  quietMode,
  stealthAudioOnly,
  onToggleStealthAudioOnly,
  secondaryAlerts,
  onToggleSecondaryAlerts,
  alarmRinging,
  onTriggerRing,
  onDismissTwoWay,
}) => {
  const [desktopVolume, setDesktopVolumeState] = React.useState<number>(getDesktopVolume);
  const volumePercent = Math.min(100, Math.round(desktopVolume * 100));
  const soundKey = capsulePrefs.soundKey ?? 'default';

  const applySoundKey = (nextSoundKey: string) => {
    const next: CapsulePrefs = { ...capsulePrefs, soundKey: nextSoundKey };
    try {
      window.localStorage.setItem(CAPSULE_PREFS_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failure
    }
    window.dispatchEvent(new CustomEvent(CAPSULE_PREFS_EVENT, { detail: next }));
    updateCapsule({ soundKey: nextSoundKey });
  };

  return (
    <SettingsGroup title="الصوت والتنبيهات" Icon={BellRing}>
      <SettingsRow
        stacked
        label={
          <div className="flex items-center justify-between gap-2">
            <span>صوت الكبسولة</span>
            <GlassButton
              size="sm"
              aria-label="معاينة الصوت"
              onClick={() => { if (soundKey !== 'none') previewFamilyBurst('general'); }}
              className="text-xs font-semibold"
            >
              <Play strokeWidth={1.75} className="h-3.5 w-3.5" aria-hidden="true" />
              <span>معاينة</span>
            </GlassButton>
          </div>
        }
      >
        <PillGroup
          layoutId="overlay-capsule-sound"
          label="صوت الكبسولة"
          options={CAPSULE_SOUND_OPTIONS.map((o) => ({ id: o.key, label: o.label }))}
          value={soundKey}
          onChange={applySoundKey}
        />
      </SettingsRow>

      <SettingsRow
        stacked
        label={
          <div className="flex items-center justify-between gap-2">
            <span>مستوى الصوت</span>
            <bdi dir="ltr" className="font-mono-tabular font-bold text-[var(--dr-aqua)]">
              {volumePercent}%
            </bdi>
          </div>
        }
      >
        <RangeScrub
          value={volumePercent}
          min={0}
          max={100}
          step={5}
          rtl
          label="مستوى الصوت (سطح المكتب)"
          valueText={`${volumePercent}%`}
          onChange={(pct) => {
            haptic('tick');
            const v = pct / 100;
            setDesktopVolumeState(v);
            setDesktopVolume(v);
          }}
        />
      </SettingsRow>

      <SettingsRow
        id="stealth-audio-label"
        label="صوت فقط بلا نافذة"
        hint="مفيد أثناء الاجتماعات أو مشاركة الشاشة"
      >
        <GlassSwitch
          checked={stealthAudioOnly}
          onChange={onToggleStealthAudioOnly}
          ariaLabelledBy="stealth-audio-label"
        />
      </SettingsRow>

      {typeof secondaryAlerts === 'boolean' && onToggleSecondaryAlerts && (
        <SettingsRow
          id="win-secondary-alerts-label"
          label="التنبيه على الشاشة الثانية"
          hint="عرض بطاقة التنبيه على الشاشة الثانوية دون تحريك الكبسولة"
        >
          <GlassSwitch
            checked={secondaryAlerts}
            onChange={onToggleSecondaryAlerts}
            ariaLabelledBy="win-secondary-alerts-label"
          />
        </SettingsRow>
      )}

      <div className="space-y-3 py-3">
        <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
          <span>وضع الاجتماع الحالي</span>
          <span className="font-semibold text-[var(--text-primary)]">{QUIET_MODE_LABELS[quietMode].ar}</span>
        </div>
        <div className="flex flex-wrap gap-2">
          <GlassButton size="md" onClick={onTriggerRing} className="flex-1 text-xs font-bold">
            اختبار التنبيه المتزامن
          </GlassButton>
          <AnimatePresence>
            {alarmRinging && (
              <m.div
                initial={{ opacity: 0, scale: 0.96 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.96 }}
                transition={{ duration: 0.18 }}
                className="flex flex-1"
              >
                <GlassButton variant="success" size="md" onClick={onDismissTwoWay} className="flex-1 text-xs font-bold">
                  إيقاف على الجهازين الآن
                </GlassButton>
              </m.div>
            )}
          </AnimatePresence>
        </div>
      </div>
    </SettingsGroup>
  );
};
