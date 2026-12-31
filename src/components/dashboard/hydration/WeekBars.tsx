import React, { useEffect, useMemo, useState } from 'react';
import { FormSection } from '../../medications/form/FormSection';
import { CalendarDays, Check, ChevronDown, Flame } from 'lucide-react';
import { cupViewCount } from '../../../engines/hydration/hydrationDays';
import type { HydrationDayLog } from '../../../types/dayrhythm';
import { resolveCupVisualState } from './cupState';
import { buildHydrationWeekSummary, type HydrationDayTone } from './hydrationLogModel';
import { useTr } from '../../../engines/i18nLive';

const TONE_WORD: Record<HydrationDayTone, string> = {
  exceeded: 'text-[var(--dr-ink-on-wash)]',
  met: 'text-[var(--dr-ink-on-wash)]',
  partial: 'text-[var(--dr-ink-on-wash)]',
  empty: 'text-[var(--text-muted)]',
};

const TONE_BAR: Record<HydrationDayTone, string> = {
  exceeded: 'bg-[var(--dr-aqua)]',
  met: 'bg-[var(--dr-aqua)]',
  partial: 'bg-[var(--dr-aqua)]/55',
  empty: 'bg-transparent',
};

const TONE_NUM: Record<HydrationDayTone, string> = {
  exceeded: 'text-[var(--dr-ink-on-wash)]',
  met: 'text-[var(--dr-ink-on-wash)]',
  partial: 'text-ink',
  empty: 'text-[var(--text-muted)]',
};

/** Compact collapsible 7-day hydration log ("سجل الترطيب") with smooth dropdown reveal and day details. */
export const WeekBars: React.FC<{ history: HydrationDayLog[]; cupSizeMl?: number }> = ({
  history,
  cupSizeMl = 250,
}) => {
  const tr = useTr();
  // `tr` changes with the language; the summary holds translated labels.
  const summary = useMemo(() => buildHydrationWeekSummary(history), [history, tr]);
  const [open, setOpen] = useState(false);
  const [selectedKey, setSelectedKey] = useState<string>('');

  useEffect(() => {
    if (summary.days.length === 0) return;
    if (!summary.days.some((d) => d.dateKey === selectedKey)) {
      setSelectedKey(summary.days[summary.days.length - 1].dateKey);
    }
  }, [summary.days, selectedKey]);

  if (summary.days.length === 0) return null;

  const selected =
    summary.days.find((d) => d.dateKey === selectedKey) ?? summary.days[summary.days.length - 1];
  const selectedTotalSlots = cupViewCount(selected.targetCups, selected.slots);
  const selectedMl = selected.cupsLogged * cupSizeMl;
  const selectedTargetMl = selected.targetCups * cupSizeMl;

  return (
    <div dir={tr('rtl', 'ltr')}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls="hydration-log-dropdown"
        onClick={() => setOpen((v) => !v)}
        className="dr-press w-full min-h-[44px] px-3 py-1.5 rounded-xl glass-btn flex items-center justify-between gap-2 cursor-pointer transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dr-aqua)]"
      >
        <span className="flex items-center gap-2 min-w-0">
          <CalendarDays className="w-4 h-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="text-[13px] font-semibold text-ink truncate">{tr('سجل الترطيب', 'Hydration log')}</span>
        </span>

        <span className="flex items-center gap-1.5 font-mono-tabular text-xs shrink-0">
          <span className="hidden sm:inline text-[var(--text-muted)]">
            {tr('المتوسط', 'Average')} <strong className="text-ink"><bdi dir="ltr">{summary.averageCups}</bdi></strong>
          </span>
          <span className="hidden sm:inline text-[var(--text-muted)]" aria-hidden="true">·</span>
          <strong className={`font-medium ${summary.metDays > 0 ? 'text-[var(--dr-ink-on-wash)]' : 'text-[var(--text-muted)]'}`}>
            <bdi dir="ltr">{summary.metDays}/{summary.totalDays}</bdi>
          </strong>
          {summary.streakDays >= 2 && (
            <span className="inline-flex items-center gap-0.5 text-[var(--dr-ink-on-wash)] font-semibold">
              <Flame className="w-3 h-3 shrink-0" aria-hidden="true" />
              <bdi dir="ltr">{summary.streakDays}</bdi>
            </span>
          )}
          <ChevronDown
            className={`w-4 h-4 shrink-0 text-[var(--text-muted)] transition-transform duration-200 ease-out motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </span>
      </button>

      <FormSection show={open}>
            <div id="hydration-log-dropdown" className="mt-2 space-y-3">
              <ul className="grid grid-cols-7 rounded-xl border border-hairline bg-well py-1 sm:gap-1 sm:p-1.5" aria-label={tr('سجل الترطيب لآخر 7 أيام', 'Hydration log, last 7 days')}>
                {summary.days.map((day) => {
                  const isSelected = day.dateKey === selected.dateKey;
                  const aria = tr(`${day.shortLabelAr}: ${day.cupsLogged} من ${day.targetCups} كوب · ${day.statusAr}`, `${day.shortLabelAr}: ${day.cupsLogged} of ${day.targetCups} cups · ${day.statusAr}`);
                  return (
                    <li key={day.dateKey} className="min-w-0">
                      <button
                        type="button"
                        aria-pressed={isSelected}
                        aria-label={aria}
                        onClick={() => setSelectedKey(day.dateKey)}
                        className={`dr-press w-full min-h-[44px] py-1.5 px-0.5 rounded-xl border flex flex-col items-center gap-1.5 cursor-pointer transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--dr-aqua)] ${
                          isSelected
                            ? 'dr-chosen'
                            : 'border-transparent hover:border-[var(--border-subtle)] hover:bg-[var(--bg-surface)]/60'
                        }`}
                      >
                        <span className={`font-mono-tabular text-sm font-bold leading-none ${TONE_NUM[day.tone]}`}>
                          <bdi dir="ltr">{day.cupsLogged}</bdi>
                        </span>

                        <span
                          aria-hidden="true"
                          className="relative block h-14 sm:h-16 w-full max-w-[22px] overflow-hidden rounded-[7px] bg-ink/8"
                        >
                          <span
                            className={`absolute inset-x-0 bottom-0 rounded-t-[4px] transition-[height] duration-300 ease-out motion-reduce:transition-none ${TONE_BAR[day.tone]}`}
                            style={{ height: `${day.barHeightPct}%` }}
                          />
                          <span
                            className="absolute inset-x-0 border-t border-dashed border-ink/30"
                            style={{ bottom: `${day.goalLinePct}%` }}
                          />
                        </span>

                        <span
                          className={`w-full truncate text-center text-[11px] leading-tight ${
                            day.isToday
                              ? 'font-bold text-[var(--dr-ink-on-wash)]'
                              : isSelected
                                ? 'font-semibold text-ink'
                                : 'text-[var(--text-muted)]'
                          }`}
                        >
                          {day.shortLabelAr}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>

              <div className="space-y-2" aria-live="polite">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[15px] font-bold text-ink">{selected.isToday ? tr('اليوم', 'Today') : selected.labelAr}</span>
                    <span className={`text-[13px] font-medium ${TONE_WORD[selected.tone]}`}>
                      {selected.statusAr}
                    </span>
                  </div>
                  <div className="font-mono-tabular text-xs text-[var(--dr-ink-soft)] flex items-center gap-1.5">
                    <strong className={TONE_NUM[selected.tone]}>
                      <bdi dir="ltr">{selected.cupsLogged}/{selected.targetCups}</bdi>
                    </strong>
                    <span>{tr('كوب', 'cups')}</span>
                    <span>·</span>
                    <span>
                      <bdi dir="ltr">{selectedMl}/{selectedTargetMl}</bdi> {tr('مل', 'ml')}
                    </span>
                    <span>·</span>
                    <strong className="text-ink">
                      <bdi dir="ltr">{selected.pct}%</bdi>
                    </strong>
                  </div>
                </div>

                <div className="grid grid-cols-[repeat(auto-fit,minmax(22px,1fr))] gap-1 sm:gap-1.5" role="group" aria-label={tr('تفاصيل أكواب اليوم المحدد', 'Cups of the selected day')}>
                  {Array.from({ length: selectedTotalSlots }, (_, idx) => {
                    const state = resolveCupVisualState({
                      scheduled: [],
                      logged: selected.slots,
                      idx,
                      rules: { nowMinutes: 0, lowEnergyActive: false, waterPaused: false },
                      isHistorical: true,
                      historicalTarget: selected.targetCups,
                    });
                    return (
                      <span
                        key={idx}
                        title={tr(`كوب ${idx + 1}`, `Cup ${idx + 1}`)}
                        className={`inline-flex items-center justify-center h-6 px-1 rounded-[7px] border font-mono-tabular text-xs leading-none ${
                          state === 'logged'
                            ? 'dr-chosen text-[var(--dr-ink-on-wash)]'
                            : state === 'logged-extra'
                              ? 'border-dashed border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)]'
                              : 'border-hairline bg-well text-[var(--text-muted)]'
                        }`}
                      >
                        {state === 'logged' ? (
                          <Check className="w-3 h-3" strokeWidth={2.5} aria-hidden="true" />
                        ) : (
                          <bdi dir="ltr">{state === 'logged-extra' ? `+${idx + 1 - selected.targetCups}` : idx + 1}</bdi>
                        )}
                      </span>
                    );
                  })}
                </div>
              </div>
            </div>
      </FormSection>
    </div>
  );
};
