import React from 'react';
import { useReducedMotion } from 'framer-motion';
import type { HabitMagnetPeriod } from '../../../types/dayrhythm';
import { minArcPath, R_RIM, ringArc } from './radialDialMath';
import type { PrayerArc } from './useHabitMagnets';

/** Prayer periods: hatched guard + prayer wedge, and one solid rim from Adhan to prayer end. */
export const HabitDialPrayerLayer = React.memo(function HabitDialPrayerLayer({
  arcs, period, hatchId,
}: {
  arcs: PrayerArc[];
  period?: HabitMagnetPeriod;
  hatchId: string;
}) {
  const reduced = useReducedMotion();
  const fade = reduced ? undefined : 'opacity 190ms ease-out';

  return (
    <g>
      {arcs.map((a) => {
        const on = a.period === period;
        return (
          <g key={a.period} data-prayer-arc={a.period}>
            <path d={minArcPath(a.from, a.to)} fill={`url(#${hatchId})`} />
            <path
              d={ringArc(R_RIM, a.adhan, a.to)}
              fill="none"
              stroke="var(--dr-dial-rim)"
              strokeWidth="3"
              strokeLinecap="round"
              style={{ opacity: on ? 1 : 0.45, transition: fade }}
            />
          </g>
        );
      })}
    </g>
  );
});
