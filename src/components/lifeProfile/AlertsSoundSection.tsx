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

const REPEAT_OPTIONS: readonly SoundRepeatSetting[] = [1, 2, 3, 4, 'continuous'];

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
                اضغط على أي فئة لتجربة نغمتها · ∞ مستمر حتى الإيقاف
              </p>
              <div className="divide-y divide-hairline">
                {SOUND_CATEGORIES.map((cat) => {
                  const meta = TASK_SOUND_META[cat];
                  const currentRepeat = soundRepeats[cat] ?? 1;
                  return (
                    <div key={cat} className="py-2 flex flex-wrap items-center justify-between gap-2 dr-phone-meta text-xs">
                      <button
                        type="button"
                        onClick={() => onTriggerTaskAlert?.(meta.labelAr, cat, { isTest: true, bypassSanctuary: true })}
                        className="dr-press min-h-[44px] flex items-center gap-2 text-ink hover:text-[var(--dr-aqua)] cursor-pointer text-start"
                        title="تجربة النغمة"
                      >
                        <span aria-hidden="true">{meta.icon}</span>
                        <span className="dr-phone-body font-medium">{meta.labelAr}</span>
                        <Volume2 strokeWidth={1.75} className="w-4 h-4 text-[var(--text-muted)] shrink-0" aria-hidden="true" />
                      </button>
                      <div className="flex items-center gap-1 font-mono-tabular">
                        {REPEAT_OPTIONS.map((opt) => {
                          const selected = currentRepeat === opt;
                          return (
                            <button
                              key={String(opt)}
                              type="button"
                              aria-pressed={selected}
                              onClick={() => onUpdateSoundRepeat(cat, opt)}
                              className={`dr-press dr-press--chip min-w-[44px] min-h-[44px] px-2 py-1 rounded-xl border dr-phone-meta text-xs cursor-pointer transition-colors ${
                                selected
                                  ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)] font-semibold'
                                  : 'border-hairline text-[var(--text-muted)] hover:text-ink'
                              }`}
                            >
                              {opt === 'continuous' ? '∞' : <bdi dir="ltr">{opt}×</bdi>}
                            </button>
                          );
                        })}
                      </div>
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
