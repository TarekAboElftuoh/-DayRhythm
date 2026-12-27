import React, { useMemo } from 'react';
import type { MedicationItem } from '../../types/dayrhythm';
import {
  addDaysUtc, formatArabicShortDate, getDosesTakenOnDate, getDoseTimes, isMedScheduledOnWeekday,
  parseIsoUtc, toIsoDateUtc,
} from './chartHelpers';

/** Last 14 days of taken vs scheduled; the percentage starts at the first logged day. */
export const AdherenceStrip14: React.FC<{ medications: MedicationItem[]; todayCairoIso: string }> = ({
  medications, todayCairoIso,
}) => {
  const { days, percent, tracked } = useMemo(() => {
    const today = parseIsoUtc(todayCairoIso);
    const series = Array.from({ length: 14 }, (_, i) => {
      const date = addDaysUtc(today, i - 13);
      const dateIso = toIsoDateUtc(date);
      let taken = 0;
      let scheduled = 0;
      for (const med of medications) {
        if (isMedScheduledOnWeekday(med, date.getUTCDay())) scheduled += Math.max(1, getDoseTimes(med).length);
        taken += getDosesTakenOnDate(med, dateIso, todayCairoIso);
      }
      return { dateIso, label: formatArabicShortDate(date), taken, scheduled };
    });
    const first = series.findIndex((d) => d.taken > 0);
    const active = first < 0 ? [] : series.slice(first);
    const taken = active.reduce((sum, d) => sum + d.taken, 0);
    const scheduled = active.reduce((sum, d) => sum + d.scheduled, 0);
    return { days: series, tracked: active.length, percent: scheduled > 0 ? Math.min(100, Math.round((taken / scheduled) * 100)) : 0 };
  }, [medications, todayCairoIso]);

  return (
    <div className="pt-3 border-t border-hairline space-y-2">
      <p className="text-xs text-[var(--text-muted)]">
        {tracked ? <>
          الالتزام خلال <bdi dir="ltr">{tracked}</bdi> من <bdi dir="ltr">14</bdi> يومًا ·{' '}
          <bdi dir="ltr" className="font-mono-tabular font-semibold text-ink">{percent}%</bdi>
        </> : 'يبدأ سجل الالتزام مع أول جرعة مسجلة'}
      </p>
      <div className="flex items-end gap-1" aria-hidden="true">
        {days.map((d, i) => (
          <span key={d.dateIso} title={`${d.label}: ${d.taken}/${d.scheduled}`} className={`relative h-6 flex-1 overflow-hidden rounded-sm ${i < days.length - tracked ? 'border border-dashed border-hairline' : 'bg-track'}`}>
            <span
              className="absolute inset-x-0 bottom-0 bg-[var(--dr-aqua)]"
              style={{ height: `${d.scheduled > 0 ? Math.min(100, (d.taken / d.scheduled) * 100) : d.taken > 0 ? 100 : 0}%` }}
            />
          </span>
        ))}
      </div>
    </div>
  );
};
