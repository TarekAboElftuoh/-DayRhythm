import React from 'react';
import { formatMinutes12h } from '../../engines/prayer/formatting';
import { RitualCardShell } from './RitualCardShell';
import type { DaySummary } from './ritualWindow';

const Stat: React.FC<{ label: string; value: string }> = ({ label, value }) => (
  <div className="rounded-xl border border-white/10 px-3 py-2">
    <dt className="text-xs text-zinc-400">{label}</dt>
    <dd className="text-sm font-bold text-white"><bdi dir="ltr" className="font-mono-tabular">{value}</bdi></dd>
  </div>
);

export const IshaRecapCard: React.FC<{
  summary: DaySummary;
  cups: number;
  targetCups: number;
  fajrMin: number | undefined;
  onDismiss: () => void;
}> = ({ summary, cups, targetCups, fajrMin, onDismiss }) => (
  <RitualCardShell title="ختام اليوم" dismissLabel="إخفاء لهذه الليلة" onDismiss={onDismiss}>
    <dl className="grid grid-cols-3 gap-2">
      <Stat label="مهام منجزة" value={String(summary.done)} />
      <Stat label="عادات منجزة" value={String(summary.habits)} />
      <Stat label="أكواب الماء" value={`${cups}/${targetCups}`} />
    </dl>
    {summary.open > 0 && (
      <p className="text-xs text-zinc-400">
        مهام باقية: <bdi dir="ltr" className="font-mono-tabular">{summary.open}</bdi>. الغد يتّسع لها.
      </p>
    )}
    {fajrMin !== undefined && (
      <p className="text-sm text-zinc-300">
        فجر الغد{' '}
        <bdi dir="ltr" className="font-mono-tabular font-bold text-[var(--dr-aqua)]">{formatMinutes12h(fajrMin, 'ar')}</bdi>
      </p>
    )}
  </RitualCardShell>
);
