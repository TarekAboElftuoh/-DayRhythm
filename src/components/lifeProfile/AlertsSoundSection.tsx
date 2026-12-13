import React, { useState } from 'react';
import { ChevronDown, ChevronLeft, SlidersHorizontal, Volume2 } from 'lucide-react';
import type {
  LifeProfile,
  SoundRepeatMap,
  SoundRepeatSetting,
  TaskSoundCategory,
} from '../../types/dayrhythm';
import { PillGroup } from '../ui/scrub/PillGroup';
import { ScrubTrack } from '../ui/scrub/ScrubTrack';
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
  const [isRingAccordionOpen, setIsRingAccordionOpen] = useState(false);
  const pauseSec = Math.min(6, draft.ringPauseSeconds ?? 2);

  return (
    <SettingsCard title="التنبيهات والصوت" Icon={Volume2}>
      <div className="space-y-2 text-start">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-[var(--text-primary)]">مدة التأجيل الافتراضية</span>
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
        <div className="pt-2 border-t border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)]">
          <button
            type="button"
            aria-expanded={isRingAccordionOpen}
            onClick={() => setIsRingAccordionOpen((open) => !open)}
            className="glass-card w-full min-h-[44px] flex items-center justify-between gap-2 rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] px-3 py-3 text-start hover:border-[var(--dr-aqua)]/40 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-xs font-semibold text-[var(--text-primary)]">إعدادات الرنين والتكرار</div>
              <div className="text-xs text-[var(--text-muted)]">تخصيص عدد رنات كل فئة</div>
            </div>
            <ChevronDown
              strokeWidth={1.75}
              className={`w-4 h-4 text-[var(--dr-aqua)] shrink-0 transition-transform duration-200 ${
                isRingAccordionOpen ? 'rotate-180' : ''
              }`}
              aria-hidden="true"
            />
          </button>

          {isRingAccordionOpen && (
            <div className="mt-2 space-y-2 rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] bg-[var(--bg-surface)] px-3 py-2 text-start">
              <div className="flex items-center justify-between gap-3 py-2 border-b border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] text-xs">
                <span className="font-medium text-[var(--text-primary)]">الفاصل بين الرنات</span>
                <div className="flex items-center gap-2">
                  <ScrubTrack
                    value={pauseSec}
                    min={1}
                    max={6}
                    step={0.5}
                    onChange={(v) => { haptic('tick'); updateDraft((p) => ({ ...p, ringPauseSeconds: v })); }}
                    aria-label="الفاصل بين الرنات"
                    className="relative h-11 w-24 rounded-full"
                  >
                    <span
                      className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-[var(--bg-canvas)] bg-[var(--dr-aqua)]"
                      style={{ left: `${((pauseSec - 1) / 5) * 100}%` }}
                    />
                  </ScrubTrack>
                  <span className="font-mono-tabular text-[var(--dr-aqua)] font-semibold w-8 text-end">
                    {pauseSec} ث
                  </span>
                </div>
              </div>
              <p className="text-xs text-[var(--text-muted)]">
                اضغط على أي فئة لتجربة نغمتها · ∞ مستمر حتى الإيقاف
              </p>
              <div className="divide-y divide-[var(--dr-hairline)]">
                {SOUND_CATEGORIES.map((cat) => {
                  const meta = TASK_SOUND_META[cat];
                  const currentRepeat = soundRepeats[cat] ?? 1;
                  return (
                    <div key={cat} className="py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => onTriggerTaskAlert?.(meta.labelAr, cat, { isTest: true, bypassSanctuary: true })}
                        className="min-h-[44px] flex items-center gap-2 text-[var(--text-primary)] hover:text-[var(--dr-aqua)] cursor-pointer text-start"
                        title="تجربة النغمة"
                      >
                        <span aria-hidden="true">{meta.icon}</span>
                        <span className="font-medium">{meta.labelAr}</span>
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
                              className={`min-w-[44px] min-h-[44px] sm:min-w-[36px] sm:min-h-[36px] px-2 py-1 rounded-xl border text-xs cursor-pointer transition-colors ${
                                selected
                                  ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)] font-semibold'
                                  : 'border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] text-[var(--text-muted)] hover:text-[var(--text-primary)]'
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
            </div>
          )}
        </div>
      )}

      {onOpenDeviceTab && (
        <button
          type="button"
          onClick={onOpenDeviceTab}
          className="glass-card w-full min-h-[44px] flex items-center justify-between gap-2 rounded-xl border border-[var(--dr-hairline)] [html.theme-sun_&]:border-[var(--sun-hairline)] px-3 py-3 text-start text-[var(--text-primary)] hover:border-[var(--dr-aqua)]/40 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-2 font-semibold">
            <SlidersHorizontal strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
            <span>إعدادات هذا الجهاز</span>
          </span>
          <ChevronLeft strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)] shrink-0" aria-hidden="true" />
        </button>
      )}
    </SettingsCard>
  );
};
