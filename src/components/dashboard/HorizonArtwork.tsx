import { CLOCK_H, CLOCK_W, HORIZON_Y, moonPath, type HorizonMark, type HorizonModel } from './horizonClock';

const STARS = [[56, 30], [82, 14], [112, 24], [166, 8], [206, 20], [228, 40], [32, 50]] as const;
const SUN_LOW_Y = 40;
const MOON_R = 6.5;

/** The horizon drawing. Decorative: the clock's label carries the time and the next prayer. */
export function HorizonArtwork({ model, hijriDay, hotId }: {
  model: HorizonModel;
  hijriDay: number;
  hotId: HorizonMark['id'] | null;
}) {
  const { body, marks, night, phase, rail, run, sky, ticks } = model;
  return (
    <svg viewBox={`0 0 ${CLOCK_W} ${CLOCK_H}`} data-phase={phase} className="dr-horizon absolute inset-0 h-full w-full" aria-hidden="true">
      <defs>
        <linearGradient id="dr-horizon-sky" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--hz-sky)" stopOpacity="0" />
          <stop offset="1" stopColor="var(--hz-sky)" stopOpacity="0.24" />
        </linearGradient>
        <linearGradient id="dr-horizon-line" x1="0" x2="1">
          <stop offset="0" stopColor="var(--hz-sky)" stopOpacity="0" />
          <stop offset="0.06" stopColor="var(--hz-sky)" stopOpacity="0.9" />
          <stop offset="0.94" stopColor="var(--hz-sky)" stopOpacity="0.9" />
          <stop offset="1" stopColor="var(--hz-sky)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={sky} fill="url(#dr-horizon-sky)" />
      {night && STARS.map(([x, y], i) => (
        <circle key={x} cx={x} cy={y} r={i % 3 ? 0.8 : 1.2} fill="var(--text-primary)" opacity="0.6" />
      ))}
      <path className="dr-horizon__rail" d={rail} />
      <path className="dr-horizon__run" d={run} />
      <rect x="2" y={HORIZON_Y - 0.6} width={CLOCK_W - 4} height="1.4" fill="url(#dr-horizon-line)" />
      {ticks.map((t) => (
        <path key={t.x} className="dr-horizon__tick" d={`M${t.x} ${HORIZON_Y + 1}v${t.long ? 5.5 : 3}`} />
      ))}
      {night ? (
        <g transform={`translate(${body.x} ${body.y})`}>
          <circle className="dr-horizon__moon" r={MOON_R} />
          <path d={moonPath(hijriDay, MOON_R)} fill="#e9e4cf" />
        </g>
      ) : (
        <g className="dr-horizon__sun" data-low={body.y > SUN_LOW_Y || undefined}>
          <circle cx={body.x} cy={body.y} r="9" opacity="0.24" />
          <circle cx={body.x} cy={body.y} r="5.5" />
        </g>
      )}
      {marks.map((m) => (
        <circle
          key={m.id} className="dr-horizon__mark" data-state={m.state} data-hot={m.id === hotId || undefined}
          cx={m.x} cy={m.y} r={m.state === 'next' ? 4.6 : m.state === 'past' ? 3.2 : 3.9}
        />
      ))}
    </svg>
  );
}
