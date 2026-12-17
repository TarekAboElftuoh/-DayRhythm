import React from 'react';
import type { HabitMagnetPeriod } from '../../../types/dayrhythm';
import { minArcPath, minToDeg, pt, R_IN, R_RIM, ringArc } from './radialDialMath';
import type { PrayerArc } from './useHabitMagnets';

/** Prayer periods: guard rim + notch from `from` to `adhan`, Adhan tick at `adhan`, solid rim + notch to `to`. */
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
        const adhanDeg = minToDeg(a.adhan);
        const tickA = pt(R_RIM - 3, adhanDeg);
        const tickB = pt(R_IN, adhanDeg);
        return (
          <g key={a.period} data-prayer-arc={a.period}>
            {a.from < a.adhan && (
              <>
                <path d={minArcPath(a.from, a.adhan)} fill="var(--dr-dial-notch)" fillOpacity={0.24} />
                <path
                  d={ringArc(R_RIM, a.from, a.adhan)}
                  fill="none"
                  stroke="var(--dr-dial-rim)"
                  strokeWidth="4"
                  strokeDasharray="2 2"
                  style={{ opacity: on ? 0.78 : 0.34, transition: 'opacity 190ms ease-out' }}
                />
              </>
            )}
            <path d={minArcPath(a.adhan, a.to)} fill="var(--dr-dial-notch)" fillOpacity={0.45} />
            <path
              d={ringArc(R_RIM, a.adhan, a.to)}
              fill="none"
              stroke="var(--dr-dial-rim)"
              strokeWidth="4"
              style={{ opacity: on ? 1 : 0.45, transition: 'opacity 190ms ease-out' }}
            />
            <line
              x1={tickA.x}
              y1={tickA.y}
              x2={tickB.x}
              y2={tickB.y}
              stroke="var(--dr-dial-rim)"
              strokeWidth={on ? 2 : 1.5}
              strokeLinecap="round"
              style={{ opacity: on ? 1 : 0.7, transition: 'opacity 190ms ease-out' }}
            />
          </g>
        );
      })}
    </g>
  );
});
