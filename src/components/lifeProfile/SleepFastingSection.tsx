import React from 'react';

import type { DailyRhythmPlan, LifeProfile } from '../../types/dayrhythm';
import type { WorkDayNapPolicy } from '../../types/rhythm/profile';
import { ARABIC_WEEKDAYS, formatDurationAr } from '../../engines/lifeRhythmEngine';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { SEASONAL_SLEEP_CONSTANTS, fastingWakeLeadMin } from '../../engines/rhythm/seasonalSleep';
import { NumberScrub } from '../ui/scrub/NumberScrub';
import { GlassSwitch } from '../ui/GlassSwitch';
import { GlassAccordion } from '../ui/GlassAccordion';
import { haptic } from '../../services/hapticBridge';
import { SettingsCard, settingsRow } from './SettingsCard';
import { SLEEP_HOURS_MAX, SLEEP_HOURS_MIN, applySleepHours, sleepHoursOf } from './draftState';
import { TimeText } from '../ui/TimeText';

const FASTING_DAY_LETTERS = { 6: 'س', 0: 'ح', 1: 'ن', 2: 'ث', 3: 'ر', 4: 'خ', 5: 'ج' } as const;

const NAP_POLICIES: Array<{ id: WorkDayNapPolicy; label: string }> = [
  { id: 'nap_25', label: '25 د' },
  { id: 'skip', label: 'إلغاء' },
  { id: 'after_work', label: 'بعد العمل' },
];

export const SleepFastingSection: React.FC<{
  draft: LifeProfile;
  updateDraft: (updater: (prev: LifeProfile) => LifeProfile) => void;
  previewPlan: DailyRhythmPlan;
}> = ({ draft, updateDraft, previewPlan }) => {
  const toggleFastingDay = (dayId: number) =>
    updateDraft((prev) => ({
      ...prev,
      fastingDays: prev.fastingDays.includes(dayId)
        ? prev.fastingDays.filter((d) => d !== dayId)
        : [...prev.fastingDays, dayId],
    }));

  const sleepMode = previewPlan.sleepMode ?? previewPlan.seasonalSleep?.mode ?? 'long_night';
  const modeLabel =
    sleepMode === 'short_night' ? 'ليل قصير' : sleepMode === 'medium_night' ? 'ليل متوسط + قيلولة' : 'ليل طويل';
  const napStart = previewPlan.qailulahStartMin ?? null;
  const napDuration = previewPlan.qailulahDurationMin ?? 0;

  return (
    <SettingsCard title="النوم والصيام" topic="sleep">
      <div className="space-y-2 text-start">
        <span className="text-[var(--text-muted)] block">أيام الصيام الأسبوعية</span>
        <div className="grid grid-cols-7 gap-1">
          {ARABIC_WEEKDAYS.map((day) => {
            const active = draft.fastingDays.includes(day.id);
            return (
              <button
                key={day.id} type="button" aria-pressed={active} onClick={() => toggleFastingDay(day.id)}
                aria-label={day.fullAr} title={day.fullAr}
                className={`dr-press dr-press--chip min-h-[44px] min-w-0 px-0 text-center rounded-xl border dr-phone-meta text-xs font-semibold cursor-pointer transition-colors ${
                  active
                    ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]'
                    : 'border-hairline bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-ink'
                }`}
              >
                {FASTING_DAY_LETTERS[day.id]}
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-start">
        <div className="space-y-1">
          <span className="text-[var(--text-muted)] block">السحور قبل الفجر</span>
          <NumberScrub label="السحور قبل الفجر" value={draft.suhoorLeadMinutes} min={10} max={120} step={5} unit="د" onChange={(n) => { haptic('tick'); updateDraft((p) => ({ ...p, suhoorLeadMinutes: n })); }} />
        </div>
        <div className="space-y-1">
          <span className="text-[var(--text-muted)] block">هدف النوم اليومي</span>
          <NumberScrub label="هدف النوم اليومي" value={sleepHoursOf(draft)} min={SLEEP_HOURS_MIN} max={SLEEP_HOURS_MAX} step={0.5} unit="س" onChange={(n) => { haptic('tick'); updateDraft((p) => applySleepHours(p, n)); }} />
        </div>
      </div>

      <label
        htmlFor="enable-wake-alarm-switch"
        className={`${settingsRow} text-start cursor-pointer`}
      >
        <span id="enable-wake-alarm-label" className="text-ink dr-phone-body font-semibold">منبه الاستيقاظ</span>
        <GlassSwitch
          id="enable-wake-alarm-switch"
          ariaLabelledBy="enable-wake-alarm-label"
          checked={draft.enableWakeAlarm !== false}
          onChange={(checked) => {
            haptic('tick');
            updateDraft((p) => ({ ...p, enableWakeAlarm: checked }));
          }}
        />
      </label>

      <div className={`${settingsRow} flex-wrap text-start`}>
        <div className="flex items-center gap-2 font-mono-tabular text-ink">
          <span>
            <TimeText value={formatMinutes12h(previewPlan.bedtimeMin)} /> ← <TimeText value={formatMinutes12h(previewPlan.wakeMin)} />
          </span>
          <span className="text-[var(--text-muted)]">({formatDurationAr(previewPlan.totalSleepMin)})</span>
        </div>
        <div className="flex items-center gap-2">
          {napDuration > 0 && napStart !== null && (
            <span className="font-mono-tabular text-amber-300 sun:text-amber-700">
              قيلولة <TimeText value={formatMinutes12h(napStart)} /> ({napDuration} د)
            </span>
          )}
          <span className="rounded-full border border-[var(--dr-aqua)]/35 bg-[var(--dr-aqua)]/10 px-2 py-1 dr-phone-meta font-semibold text-[var(--dr-ink-on-wash)]">{modeLabel}</span>
        </div>
      </div>

      <GlassAccordion title="خيارات القيلولة" className="text-start">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="min-w-0 text-ink dr-phone-meta font-semibold">قيلولة أيام العمل</span>
            <div className="flex flex-wrap gap-2">
              {NAP_POLICIES.map(({ id, label }) => {
                const active = (draft.workDayNapPolicy ?? 'nap_25') === id;
                return (
                  <button
                    key={id} type="button" aria-pressed={active}
                    onClick={() => { haptic('tick'); updateDraft((p) => ({ ...p, workDayNapPolicy: id })); }}
                    className={`dr-press dr-press--chip min-h-[44px] px-3 py-2 rounded-xl border dr-phone-meta text-xs font-semibold cursor-pointer transition-colors ${
                      active
                        ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]'
                        : 'border-hairline bg-[var(--bg-surface)] text-[var(--text-muted)] hover:text-ink'
                    }`}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
          </div>
          <label
            htmlFor="sunnah-nap-switch"
            className={`${settingsRow} text-start cursor-pointer`}
          >
            <span id="sunnah-nap-label" className="text-ink dr-phone-body font-semibold">قيلولة السنة (20 د)</span>
            <GlassSwitch
              id="sunnah-nap-switch"
              ariaLabelledBy="sunnah-nap-label"
              checked={draft.sunnahNapMin === 20}
              onChange={(checked) => {
                haptic('tick');
                updateDraft((p) => ({ ...p, sunnahNapMin: checked ? 20 : 0 }));
              }}
            />
          </label>
      </GlassAccordion>

      <p className="text-[var(--text-muted)] leading-relaxed text-start">
        الاستيقاظ قبل الفجر بـ {SEASONAL_SLEEP_CONSTANTS.NORMAL_WAKE_BEFORE_FAJR_MIN} د (و{fastingWakeLeadMin(draft.suhoorLeadMinutes)} د للصيام)، مع قيلولة تعويضية عند قصر الليل
      </p>
    </SettingsCard>
  );
};
