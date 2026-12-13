import React from 'react';
import type { HabitMagnet, HabitMagnetPeriod } from '../../../types/dayrhythm';
import { arcPath, pt, R_RIM, ringArc } from './radialDialMath';
import type { PrayerArc } from './useHabitMagnets';

/** Prayer periods on the dial: a notch cut through the ring plus a thin accent rim. Redraws only on change. */
export const HabitDialPrayerLayer = React.memo(function HabitDialPrayerLayer({
  arcs, period, edge,
}: {
  arcs: PrayerArc[];
  period?: HabitMagnetPeriod;
  edge?: HabitMagnet['edge'];
}) {
  return (
    <g>
      {arcs.map((a) => {
        const on = a.period === period;
        const dot = on && edge ? pt(R_RIM, (edge === 'before' ? a.from : a.to) / 4) : null;
        return (
          <g key={a.period}>
            <path d={arcPath(a.from / 4, a.to / 4)} fill="var(--dr-dial-notch)" fillOpacity={0.45} />
            <path
              d={ringArc(R_RIM, a.from, a.to)}
              fill="none"
              stroke="var(--dr-dial-rim)"
              strokeWidth="4"
              style={{ opacity: on ? 1 : 0.45, transition: 'opacity 190ms ease-out' }}
            />
            {dot && <circle cx={dot.x} cy={dot.y} r="2" fill="var(--text-primary)" />}
          </g>
        );
      })}
    </g>
  );
});
