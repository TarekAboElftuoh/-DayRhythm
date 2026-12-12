import React, { useState } from 'react';
import { ChevronDown, SlidersHorizontal, Volume2 } from 'lucide-react';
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
import { AlertExtraPreviews, type PreviewAlertOptions } from './AlertExtraPreviews';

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

  return (
    <SettingsCard title="التنبيهات والصوت" Icon={Volume2}>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="font-semibold text-zinc-200">مدة زر التأجيل للتنبيهات (تعمل أيضاً من شات Gemini)</span>
          <span className="font-mono-tabular text-[var(--dr-aqua)]">الافتراضي: {draft.defaultSnoozeMinutes ?? 5} د</span>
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
        <div className="pt-2 border-t border-[var(--border-locked)]">
          <button
            type="button"
            aria-expanded={isRingAccordionOpen}
            onClick={() => setIsRingAccordionOpen((open) => !open)}
            className="glass-card w-full flex items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-end hover:border-[var(--dr-aqua)]/40 transition-colors cursor-pointer"
          >
            <div className="min-w-0">
              <div className="text-xs font-bold text-white">إعدادات الرنين والتكرار</div>
              <div className="text-xs text-zinc-400">تخصيص عدد رنات كل تنبيه</div>
            </div>
            <ChevronDown
              strokeWidth={1.75}
              className={`w-4 h-4 text-[var(--dr-aqua)] shrink-0 transition-transform duration-200 ${
                isRingAccordionOpen ? 'rotate-180' : ''
              }`}
            />
          </button>

          {isRingAccordionOpen && (
            <div className="mt-2 space-y-2 rounded-xl border border-[var(--border-locked)] bg-black/30 px-3 py-2">
              <div className="flex items-center justify-between gap-3 py-1.5 border-b border-[var(--border-locked)] text-xs">
                <span className="font-medium text-zinc-200">الوقت بين كل رنة</span>
                <div className="flex items-center gap-2">
                  <ScrubTrack
                    value={Math.min(6, draft.ringPauseSeconds ?? 2)}
                    min={1}
                    max={6}
                    step={0.5}
                    onChange={(v) => { haptic('tick'); updateDraft((p) => ({ ...p, ringPauseSeconds: v })); }}
                    aria-label="الوقت بين كل رنة"
                    className="relative h-8 w-24 rounded-full"
                  >
                    <span
                      className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-black bg-[var(--dr-aqua)]"
                      style={{ left: `${((Math.min(6, draft.ringPauseSeconds ?? 2) - 1) / 5) * 100}%` }}
                    />
                  </ScrubTrack>
                  <span className="font-mono-tabular text-[var(--dr-aqua)] font-bold w-8 text-start">
                    {Math.min(6, draft.ringPauseSeconds ?? 2)} ث
                  </span>
                </div>
              </div>
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>اضغط على أي نوع لتجربة النغمة · ∞ = مستمر حتى الإيقاف</span>
              </div>
              <div className="divide-y divide-[var(--border-locked)]">
                {(
                  ['sleep_suhoor', 'prayer', 'water', 'medication', 'meeting_event', 'focus_work', 'pomodoro', 'walk_health', 'general'] as const
                ).map((cat) => {
                  const meta = TASK_SOUND_META[cat];
                  const currentRepeat = soundRepeats[cat] ?? 1;
                  const repeatOptions: SoundRepeatSetting[] = [1, 2, 3, 4, 'continuous'];
                  return (
                    <div key={cat} className="py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                      <button
                        type="button"
                        onClick={() => onTriggerTaskAlert?.(meta.labelAr, cat, { isTest: true, bypassSanctuary: true })}
                        className="min-h-[44px] sm:min-h-0 flex items-center gap-1.5 text-zinc-200 hover:text-[var(--dr-aqua)] cursor-pointer"
                        title="تجربة النغمة الآن"
                      >
                        <span>{meta.icon}</span>
                        <span className="font-medium">{meta.labelAr}</span>
                        <Volume2 strokeWidth={1.75} className="w-4 h-4 text-zinc-500" />
                      </button>
                      <div className="flex items-center gap-1 font-mono-tabular">
                        {repeatOptions.map((opt) => {
                          const selected = currentRepeat === opt;
                          return (
                            <button
                              key={String(opt)}
                              type="button"
                              onClick={() => onUpdateSoundRepeat(cat, opt)}
                              className={`min-w-[44px] min-h-[44px] sm:min-w-0 sm:min-h-0 px-2 py-0.5 rounded-xl border text-xs cursor-pointer transition-colors ${
                                selected ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-aqua)] font-bold' : 'border-[var(--border-locked)] text-zinc-400 hover:text-zinc-200'
                              }`}
                            >
                              {opt === 'continuous' ? '∞' : `${opt}×`}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
              <AlertExtraPreviews onTrigger={onTriggerTaskAlert} />
            </div>
          )}
        </div>
      )}

      {onOpenDeviceTab && (
        <button
          type="button"
          onClick={onOpenDeviceTab}
          className="glass-card w-full min-h-[44px] flex items-center justify-between gap-2 rounded-xl border px-3.5 py-3 text-zinc-200 hover:border-[var(--dr-aqua)]/40 transition-colors cursor-pointer"
        >
          <span className="flex items-center gap-1.5 font-semibold">
            <SlidersHorizontal strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" aria-hidden="true" />
            إعدادات هذا الجهاز
          </span>
          <span className="text-[var(--dr-aqua)]" aria-hidden="true">←</span>
        </button>
      )}
    </SettingsCard>
  );
};
