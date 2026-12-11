import React from 'react';
import type { AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import type { BusySpan } from './taskScrub';

const PRAYER_STRIPES = 'repeating-linear-gradient(135deg, rgb(251 191 36 / 0.28) 0 3px, transparent 3px 6px)';
const linearFrac = (m: number): number => Math.max(0, Math.min(1440, m)) / 1440;

const place = (startMin: number, endMin: number, minToFrac: (m: number) => number): React.CSSProperties => {
  const f0 = minToFrac(startMin);
  const f1 = minToFrac(Math.min(1440, endMin));
  return { left: `${f0 * 100}%`, width: `${Math.max(0, f1 - f0) * 100}%` };
};

/** Busy time on the 24h task bar: sleep grey, other tasks / events solid amber, prayers striped amber on top. */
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
      <span key={`b-${b.id}`} data-band="busy" className="absolute inset-y-0 bg-amber-400/35" style={place(b.startMin, b.endMin, minToFrac)} />
    ))}
    {anchors.filter((a) => a.kind === 'prayer').map((a) => (
      <span key={`p-${a.startMin}`} data-band="prayer" className="absolute inset-y-0" style={{ ...place(a.startMin, a.endMin, minToFrac), backgroundImage: PRAYER_STRIPES }} />
    ))}
  </>
);
