import React from 'react';
import { useReducedMotion } from 'framer-motion';
import type { HabitMagnetPeriod } from '../../../types/dayrhythm';
import { buriedEdges } from './dialDuration';
import { minArcPath, minToDeg, pt, R_IN, R_OUT, R_RIM, ringArc } from './radialDialMath';
import type { PrayerArc } from './useHabitMagnets';

/**
 * One prayer block per prayer, edge to edge exactly where its magnets are: `from` (the "before" edge, guard
 * included) to `to` (the "after" edge). A short tick marks the Adhan inside the block.
 */
export const HabitDialPrayerLayer = React.memo(function HabitDialPrayerLayer({
  arcs, period,
}: {
  arcs: PrayerArc[];
  period?: HabitMagnetPeriod;
}) {
  const reduced = useReducedMotion();
  const fade = reduced ? undefined : 'opacity 190ms ease-out';
  return (
    <g>
      {arcs.map((a) => {
        const on = a.period === period;
        const adhanDeg = minToDeg(a.adhan);
        const tickA = pt(R_RIM - 3, adhanDeg);
        const tickB = pt(R_IN, adhanDeg);
        return (
          <g key={a.period} data-prayer-arc={a.period}>
            <path
              d={minArcPath(a.from, a.to)}
              fill="var(--dr-dial-rim)"
              style={{ opacity: on ? 0.2 : 0.1, transition: fade }}
            />
            <path
              d={ringArc(R_RIM, a.from, a.to)}
              fill="none"
              stroke="var(--dr-dial-rim)"
              strokeWidth="4"
              style={{ opacity: on ? 1 : 0.45, transition: fade }}
            />
            {a.from < a.adhan && (
              <line
                x1={tickA.x}
                y1={tickA.y}
                x2={tickB.x}
                y2={tickB.y}
                stroke="var(--dr-dial-rim)"
                strokeWidth={on ? 2 : 1.5}
                strokeLinecap="round"
                style={{ opacity: on ? 1 : 0.7, transition: fade }}
              />
            )}
          </g>
        );
      })}
      {buriedEdges(arcs).map((m) => {
        const a = pt(R_IN, minToDeg(m));
        const b = pt(R_OUT, minToDeg(m));
        return <line key={`cut:${m}`} data-prayer-edge={m} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--dr-dial-notch)" strokeWidth="1.5" />;
      })}
    </g>
  );
});
