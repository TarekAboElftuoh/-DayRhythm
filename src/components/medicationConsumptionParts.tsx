import React from 'react';
import { TrendingUp } from 'lucide-react';
import type { MedicationItem } from '../types/dayrhythm';

export const ConsumptionHeader: React.FC<{
  totalTaken14d: number;
  totalScheduled14d: number;
  avgDailyTaken: number;
  adherencePct: number;
}> = ({ totalTaken14d, totalScheduled14d, avgDailyTaken, adherencePct }) => (
  <div className="flex flex-wrap items-center justify-between gap-2">
    <div className="flex items-center gap-1.5">
      <TrendingUp strokeWidth={1.75} className="w-4 h-4 text-[var(--dr-aqua)]" />
      <h4 className="text-xs font-bold text-ink">استهلاك الجرعات (آخر 14 يوماً)</h4>
    </div>
    <div className="flex flex-wrap items-center gap-2 text-xs font-mono-tabular">
      <span className="rounded-xl bg-[#4ADE80]/10 px-1.5 py-0.5 text-[var(--dr-success)] font-semibold">
        {totalTaken14d} جرعة
      </span>
      <span className="text-[var(--dr-aqua)]">
        {avgDailyTaken > 0 ? `${avgDailyTaken.toFixed(1)}/يوم` : '0/يوم'}
      </span>
      {totalScheduled14d > 0 && totalTaken14d > 0 && (
        <span className="rounded-xl bg-ink/[0.05] px-1.5 py-0.5 text-zinc-300">
          التزام {adherencePct}%
        </span>
      )}
    </div>
  </div>
);

export const ConsumptionFilterRow: React.FC<{
  medications: MedicationItem[];
  effectiveMedId: string;
  onSelect: (id: string) => void;
}> = ({ medications, effectiveMedId, onSelect }) => {
  if (medications.length <= 1) return null;
  const chipTone = (active: boolean) =>
    active
      ? 'border-[var(--dr-aqua)] bg-[var(--dr-aqua)]/15 text-[var(--dr-ink-on-wash)] font-bold'
      : 'border-hairline bg-well/40 text-zinc-400 hover:text-zinc-200';
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => onSelect('all')}
        className={`dr-press dr-press--chip px-2 py-0.5 rounded-xl border text-xs cursor-pointer ${chipTone(effectiveMedId === 'all')}`}
      >
        كل العلاجات ({medications.length})
      </button>
      {medications.map((med) => (
        <button
          key={med.id}
          type="button"
          onClick={() => onSelect(med.id)}
          className={`dr-press dr-press--chip px-2 py-0.5 rounded-xl border text-xs truncate max-w-[140px] cursor-pointer ${chipTone(effectiveMedId === med.id)}`}
          title={med.name}
        >
          {med.name}
        </button>
      ))}
    </div>
  );
};

export const ConsumptionLegend: React.FC<{ totalTaken14d: number }> = ({ totalTaken14d }) => (
  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-400">
    <div className="flex flex-wrap items-center gap-3">
      <span className="flex items-center gap-1.5">
        <span className="inline-block w-2 h-2 rounded-xs bg-[var(--dr-success)]" />
        جرعات مأخوذة
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block w-2 h-2 rounded-xs bg-track" />
        غير مسجّل
      </span>
      <span className="flex items-center gap-1.5">
        <span className="inline-block w-3 h-0.5 bg-[var(--dr-aqua)]" />
        اتجاه 7 أيام
      </span>
    </div>
    {totalTaken14d === 0 && (
      <span className="text-zinc-500">اضغط «تم اليوم» لبدء رسم الاتجاه</span>
    )}
  </div>
);
