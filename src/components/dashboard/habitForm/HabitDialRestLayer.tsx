import React from 'react';
import type { DialRestBand } from './dialRestBands';
import { arcPath } from './radialDialMath';

/** Sleep and rest bands: a soft notch in the ring, under the prayer layer. Redraws only on change. */
export const HabitDialRestLayer = React.memo(function HabitDialRestLayer({ bands }: { bands: DialRestBand[] }) {
  return (
    <g>
      {bands.map((b) => (
        <path key={`${b.kind}:${b.from}`} d={arcPath(b.from / 4, b.to / 4)} fill="var(--dr-dial-notch)" fillOpacity={0.3} />
      ))}
    </g>
  );
});
