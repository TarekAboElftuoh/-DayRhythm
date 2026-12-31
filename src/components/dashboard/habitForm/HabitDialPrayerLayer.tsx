import React from 'react';
import { useReducedMotion } from 'framer-motion';
import type { HabitMagnetPeriod } from '../../../types/dayrhythm';
import { buriedEdges } from './dialDuration';
import { minArcPath, minToDeg, pt, R_IN, R_OUT, R_RIM, ringArc } from './radialDialMath';
import type { PrayerArc } from './useHabitMagnets';

/** Thin like the sun arcs; butt caps so each line starts and ends on the exact magnet minute. */
export const PRAYER_LINE_W = 1.5;
export const PRAYER_LINE_W_ON = 2;
/** The pre-Adhan guard reads as the quieter start of the same line: no tick, no stick. */
export const GUARD_LINE_OPACITY = 0.4;

/**
 * One clean line per prayer on its real period, edge to edge where its magnets are: `from` (the "before" edge,
 * guard included) to `to` (the "after" edge). From the Adhan on, the line is full strength.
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
        const width = on ? PRAYER_LINE_W_ON : PRAYER_LINE_W;
        return (
          <g key={a.period} data-prayer-arc={a.period}>
            <path d={minArcPath(a.from, a.to)} fill="var(--dr-aqua-secondary)" style={{ opacity: on ? 1 : 0.8, transition: fade }} />
            <g fill="none" stroke="var(--dr-dial-rim)" strokeWidth={width} style={{ opacity: on ? 1 : 0.6, transition: fade }}>
              <path d={ringArc(R_RIM, a.from, a.to)} strokeOpacity={GUARD_LINE_OPACITY} />
              {a.adhan < a.to && <path d={ringArc(R_RIM, Math.max(a.from, a.adhan), a.to)} />}
            </g>
          </g>
        );
      })}
      {buriedEdges(arcs).map((m) => {
        // A gap, not a stick: the background colour parts the line and the block where two prayers meet,
        // and never the empty strip between them.
        const [l0, l1, b0, b1] = [R_RIM - 2, R_RIM + 2, R_IN, R_OUT].map((r) => pt(r, minToDeg(m)));
        const d = `M${l0.x} ${l0.y}L${l1.x} ${l1.y}M${b0.x} ${b0.y}L${b1.x} ${b1.y}`;
        return <path key={`cut:${m}`} data-prayer-edge={m} d={d} stroke="var(--dr-dial-notch)" strokeWidth="1.5" />;
      })}
    </g>
  );
});
