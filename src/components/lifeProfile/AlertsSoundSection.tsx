import React from 'react';
import { ChevronLeft, SlidersHorizontal, Volume2 } from 'lucide-react';
import type {
  LifeProfile,
  SoundRepeatMap,
  SoundRepeatSetting,
  TaskSoundCategory,
} from '../../types/dayrhythm';
import { PillGroup } from '../ui/scrub/PillGroup';
import { GlassAccordion } from '../ui/GlassAccordion';
import { GlassSelect } from '../ui/GlassSelect';
import { GlassSlider } from '../ui/GlassSlider';
import { haptic } from '../../services/hapticBridge';
import { TASK_SOUND_META } from '../../engines/audioEngine';
import { SettingsCard } from './SettingsCard';
import type { PreviewAlertOptions } from './AlertExtraPreviews';

const SOUND_CATEGORIES: readonly TaskSoundCategory[] = [
  'sleep_suhoor',
  'prayer',
  'water',
  'medication',
  'meeting_event',
  'focus_work',
  'pomodoro',
  'walk_health',
  'general',
];

const REPEAT_SELECT_OPTIONS: ReadonlyArray<{ id: string; label: string }> = [
  { id: '1', label: '1×' },
  { id: '2', label: '2×' },
  { id: '3', label: '3×' },
  { id: '4', label: '4×' },
  { id: 'continuous', label: 'مستمر' },
];

export const AlertsSoundSection: React.FC<{
  draft: LifeProfile;
  updateDraft: (updater: (prev: LifeProfile) => LifeProfile) => void;
  soundRepeats?: SoundRepeatMap;
  onUpdateSoundRepeat?: (category: TaskSoundCategory, setting: SoundRepeatSetting) => void;
  onTriggerTaskAlert?: (
    title: string,
    category: TaskSoundCategory,
    options?: PreviewAlertOptions
  ) => void;
  /** Opens this device's dedicated settings tab (PC Mode or Phone). */
  onOpenDeviceTab?: () => void;
}> = ({ draft, updateDraft, soundRepeats, onUpdateSoundRepeat, onTriggerTaskAlert, onOpenDeviceTab }) => {
  const pauseSec = Math.min(6, draft.ringPauseSeconds ?? 2);

  return (
    <SettingsCard title="التنبيهات والصوت" topic="alerts">
      <div className="space-y-2 text-start">
        <div className="flex flex-wrap items-center justify-between gap-2 dr-phone-meta text-xs">
          <span className="dr-phone-body font-semibold text-ink">مدة التأجيل الافتراضية</span>
          <span className="font-mono-tabular text-[var(--dr-aqua)]">{draft.defaultSnoozeMinutes ?? 5} د</span>
        </div>
        <PillGroup
          layoutId="sched-snooze-pill"
          label="مدة التأجيل"
          options={([5, 10, 15] as const).map((m) => ({ id: m, label: `${m} دقائق` }))}
          value={draft.defaultSnoozeMinutes ?? 5}
          onChange={(mins) => updateDraft((p) => ({ ...p, defaultSnoozeMinutes: mins }))}
        />
      </div>

      {soundRepeats && onUpdateSoundRepeat && (
        <div className="pt-2 border-t border-hairline">
          <GlassAccordion title="إعدادات الرنين والتكرار" className="text-start">
              <GlassSlider
                label="الفاصل بين الرنات"
                value={pauseSec}
                min={1}
                max={6}
                step={0.5}
                unit="ث"
                onChange={(v) => { haptic('tick'); updateDraft((p) => ({ ...p, ringPauseSeconds: v })); }}
              />
              <p className="dr-phone-meta text-xs text-[var(--text-muted)]">
                اضغط على أي فئة لتجربة نغمتها · مستمر حتى الإيقاف
              </p>
              <div className="divide-y divide-hairline">
                {SOUND_CATEGORIES.map((cat) => {
                  const meta = TASK_SOUND_META[cat];
                  const currentRepeat = soundRepeats[cat] ?? 1;
                  return (
                    <div key={cat} className="py-2 flex items-center justify-between gap-2 dr-phone-meta text-xs">
                      <button
                        type="button"
                        onClick={() => onTriggerTaskAlert?.(meta.labelAr, cat, { isTest: true, bypassSanctuary: true })}
                        className="dr-press min-h-[44px] min-w-0 flex-1 flex items-center gap-2 text-ink hover:text-[var(--dr-aqua)] cursor-pointer text-start"
                        title="تجربة النغمة"
                      >
                        <span aria-hidden="true" className="shrink-0">{meta.icon}</span>
                        <span className="min-w-0 truncate dr-phone-body font-medium">{meta.labelAr}</span>
                        <Volume2 strokeWidth={1.75} className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                      </button>
                      <GlassSelect
                        label={`تكرار ${meta.labelAr}`}
                        value={String(currentRepeat)}
                        options={REPEAT_SELECT_OPTIONS}
                        onChange={(id) =>
                          onUpdateSoundRepeat(cat, id === 'continuous' ? 'continuous' : (Number(id) as SoundRepeatSetting))
                        }
                        className="min-w-24 max-w-[46%] shrink-0 font-mono-tabular"
                      />
                    </div>
                  );
                })}
              </div>
          </GlassAccordion>
        </div>
      )}

      {onOpenDeviceTab && (
        <button
          type="button"
          onClick={onOpenDeviceTab}
          className="dr-press w-full min-h-[44px] flex items-center justify-between gap-2 border-t border-hairline py-2 text-start text-ink hover:text-[var(--dr-aqua)] transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2 dr-phone-meta font-semibold">
            <SlidersHorizontal strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
            <span>إعدادات هذا الجهاز</span>
          </span>
          <ChevronLeft strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
        </button>
      )}
    </SettingsCard>
  );
};
