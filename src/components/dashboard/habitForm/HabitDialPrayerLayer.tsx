import React from 'react';
import type { HabitMagnetPeriod } from '../../../types/dayrhythm';
import { minArcPath, R_RIM, ringArc } from './radialDialMath';
import type { PrayerArc } from './useHabitMagnets';

/** Prayer periods: a notch and accent rim that start exactly at the adhan; the guard before it is a fainter notch. */
export const HabitDialPrayerLayer = React.memo(function HabitDialPrayerLayer({
  arcs, period,
}: {
  arcs: PrayerArc[];
  period?: HabitMagnetPeriod;
}) {
  return (
    <g>
      {arcs.map((a) => {
        const on = a.period === period;
        return (
          <g key={a.period}>
            {a.from < a.adhan && <path d={minArcPath(a.from, a.adhan)} fill="var(--dr-dial-notch)" fillOpacity={0.2} />}
            <path d={minArcPath(a.adhan, a.to)} fill="var(--dr-dial-notch)" fillOpacity={0.45} />
            <path
              d={ringArc(R_RIM, a.adhan, a.to)}
              fill="none"
              stroke="var(--dr-dial-rim)"
              strokeWidth="4"
              style={{ opacity: on ? 1 : 0.45, transition: 'opacity 190ms ease-out' }}
            />
          </g>
        );
      })}
    </g>
  );
});
