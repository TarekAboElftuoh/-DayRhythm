import React from 'react';
import type { AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import type { BusySpan } from './taskScrub';

// Same quiet hatch as locked blocks on the day grid (TimeBlockStaticCards).
const BUSY_HATCH =
  'repeating-linear-gradient(-45deg, color-mix(in srgb, var(--text-muted) 7%, transparent) 0px, color-mix(in srgb, var(--text-muted) 7%, transparent) 4px, transparent 4px, transparent 10px)';
const linearFrac = (m: number): number => Math.max(0, Math.min(1440, m)) / 1440;

const place = (startMin: number, endMin: number, minToFrac: (m: number) => number): React.CSSProperties => {
  const f0 = minToFrac(startMin);
  const f1 = minToFrac(Math.min(1440, endMin));
  return { left: `${f0 * 100}%`, width: `${Math.max(0, f1 - f0) * 100}%` };
};

/** Busy time on the 24h task bar recedes: sleep grey, tasks / events / prayers a quiet hatch. Free time stays open. */
export const BusyBands: React.FC<{
  anchors?: AnchorLike[];
  busy?: BusySpan[];
  minToFrac?: (m: number) => number;
}> = ({ anchors = [], busy = [], minToFrac = linearFrac }) => (
  <>
    {anchors.filter((a) => a.kind === 'sleep').map((a) => (
      <span key={`s-${a.startMin}`} data-band="sleep" className="absolute inset-y-0 bg-zinc-500/30" style={place(a.startMin, a.endMin, minToFrac)} />
    ))}
    {busy.map((b) => (
      <span key={`b-${b.id}`} data-band="busy" className="absolute inset-y-0 bg-[var(--text-muted)]/10" style={{ ...place(b.startMin, b.endMin, minToFrac), backgroundImage: BUSY_HATCH }} />
    ))}
    {anchors.filter((a) => a.kind === 'prayer').map((a) => (
      <span key={`p-${a.startMin}`} data-band="prayer" className="absolute inset-y-0 bg-[var(--text-muted)]/10" style={{ ...place(a.startMin, a.endMin, minToFrac), backgroundImage: BUSY_HATCH }} />
    ))}
  </>
);
