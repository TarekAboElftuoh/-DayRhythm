import React from 'react';
import { useReducedMotion } from 'framer-motion';
import { minArcPath } from './radialDialMath';
import type { DialWallBand } from './dialWalls';

const REST_KINDS = new Set<DialWallBand['kind']>(['sleep', 'suhoor', 'nap', 'postFajrRest']);

/**
 * Rest walls on the dial: one calm continuous band each (sleep, Suhoor, naps, post-Fajr rest).
 * Other habits are not drawn here: a short slot would only read as a stray dot. They still count as walls,
 * so a clash shows exactly where it happens, in amber on the habit's own span, with the "when & why" warning.
 */
export const HabitDialWallLayer = React.memo(function HabitDialWallLayer({
  bands,
}: {
  bands: ReadonlyArray<DialWallBand>;
}) {
  const reduced = useReducedMotion();
  const transition = reduced ? undefined : { transition: 'opacity 190ms ease-out' };

  return (
    <g>
      {bands.filter((b) => REST_KINDS.has(b.kind)).map((b) => (
        <path
          key={`${b.kind}:${b.from}:${b.to}`}
          d={minArcPath(b.from, b.to)}
          fill="var(--dr-dial-notch)"
          fillOpacity={0.3}
          style={transition}
        />
      ))}
    </g>
  );
});
