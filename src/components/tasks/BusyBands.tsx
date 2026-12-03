import React from 'react';
import type { AnchorLike } from '../../engines/rhythm/dayTaskTimeline';
import type { BusySpan } from './taskScrub';

const PRAYER_STRIPES = 'repeating-linear-gradient(135deg, rgb(251 191 36 / 0.28) 0 3px, transparent 3px 6px)';

const place = (startMin: number, endMin: number): React.CSSProperties => ({
  left: `${(startMin / 1440) * 100}%`,
  width: `${(Math.max(0, Math.min(1440, endMin) - startMin) / 1440) * 100}%`,
});

/** Busy time on the 24h task bar: sleep grey, other tasks / events solid amber, prayers striped amber on top. */
export const BusyBands: React.FC<{ anchors?: AnchorLike[]; busy?: BusySpan[] }> = ({ anchors = [], busy = [] }) => (
  <>
    {anchors.filter((a) => a.kind === 'sleep').map((a) => (
      <span key={`s-${a.startMin}`} data-band="sleep" className="absolute inset-y-0 bg-zinc-500/30" style={place(a.startMin, a.endMin)} />
    ))}
    {busy.map((b) => (
      <span key={`b-${b.id}`} data-band="busy" className="absolute inset-y-0 bg-amber-400/35" style={place(b.startMin, b.endMin)} />
    ))}
    {anchors.filter((a) => a.kind === 'prayer').map((a) => (
      <span key={`p-${a.startMin}`} data-band="prayer" className="absolute inset-y-0" style={{ ...place(a.startMin, a.endMin), backgroundImage: PRAYER_STRIPES }} />
    ))}
  </>
);
