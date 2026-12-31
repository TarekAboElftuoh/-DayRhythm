import React, { useMemo } from 'react';
import type { MedicationItem } from '../../types/dayrhythm';
import { adherence14 } from './adherence14';
import { formatArabicShortDate, parseIsoUtc } from './chartHelpers';

/** Last 14 days of taken vs scheduled; the percentage starts at the first logged day. */
export const AdherenceStrip14: React.FC<{ medications: MedicationItem[]; todayCairoIso: string }> = ({
  medications, todayCairoIso,
}) => {
  const { days, percent, tracked } = useMemo(() => {
    const result = adherence14(medications, todayCairoIso);
    return { ...result, days: result.days.map((d) => ({ ...d, label: formatArabicShortDate(parseIsoUtc(d.dateIso)) })) };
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
