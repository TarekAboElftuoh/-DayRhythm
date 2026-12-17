import React from 'react';
import { useReducedMotion } from 'framer-motion';
import { minArcPath } from './radialDialMath';
import type { DialWallBand } from './dialWalls';

const REST_KINDS = new Set<DialWallBand['kind']>(['sleep', 'suhoor', 'nap', 'postFajrRest']);

/** Placer walls on the dial: hatched wedges through the ring; habit walls render lighter. */
export const HabitDialWallLayer = React.memo(function HabitDialWallLayer({
  bands, hatchId,
}: {
  bands: ReadonlyArray<DialWallBand>;
  hatchId: string;
}) {
  const reduced = useReducedMotion();
  const transition = reduced ? undefined : { transition: 'opacity 190ms ease-out' };

  return (
    <g>
      {bands.map((b) => (
        <path
          key={`${b.kind}:${b.from}:${b.to}`}
          d={minArcPath(b.from, b.to)}
          fill={`url(#${hatchId})`}
          fillOpacity={REST_KINDS.has(b.kind) ? 1 : 0.2}
          style={transition}
        />
      ))}
    </g>
  );
});
