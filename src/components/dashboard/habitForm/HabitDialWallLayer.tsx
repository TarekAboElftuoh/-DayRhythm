import React from 'react';
import { useReducedMotion } from 'framer-motion';
import { arcPath, R_RIM, ringArc } from './radialDialMath';
import type { DialWallBand } from './dialWalls';

const REST_KINDS = new Set<DialWallBand['kind']>(['sleep', 'suhoor', 'nap', 'postFajrRest']);

/** Placer walls on the dial: rest/sleep notches through the ring, other habits as a dashed rim. */
export const HabitDialWallLayer = React.memo(function HabitDialWallLayer({
  bands,
}: {
  bands: ReadonlyArray<DialWallBand>;
}) {
  const reduced = useReducedMotion();
  const transition = reduced ? undefined : { transition: 'opacity 190ms ease-out' };

  return (
    <g>
      {bands.map((b) => {
        const key = `${b.kind}:${b.from}:${b.to}`;
        if (REST_KINDS.has(b.kind)) {
          return (
            <path
              key={key}
              d={arcPath(b.from / 4, b.to / 4)}
              fill="var(--dr-dial-notch)"
              fillOpacity={0.3}
              style={transition}
            />
          );
        }
        return (
          <path
            key={key}
            d={ringArc(R_RIM, b.from, b.to)}
            fill="none"
            stroke="var(--text-muted)"
            strokeWidth="2.5"
            strokeDasharray="2 3"
            style={{ opacity: 0.35, ...transition }}
          />
        );
      })}
    </g>
  );
});
