import { useId } from 'react';
import { m as motion, useReducedMotion } from 'framer-motion';
import { conflictWalls, habitSpan, wallOverlaps } from './dialDuration';
import { HabitDialPrayerLayer } from './HabitDialPrayerLayer';
import { HabitDialWallLayer } from './HabitDialWallLayer';
import {
  C, CONFLICT, durationArc, HOUR_LABELS, minArcPath, minToDeg, pt, R_HANDLE, R_HUB, R_IN,
  R_OUT, R_TICK_IN, R_TICK_OUT, ringArc, SUN_ARC_R, V,
} from './radialDialMath';
import type { RadialDialProps, useHabitDialDrag } from './useHabitDialDrag';

type HabitDialArtworkProps = Pick<RadialDialProps, 'habitDurationMin' | 'habitMagnet' | 'dailyRhythmPlan'>
  & Pick<ReturnType<typeof useHabitDialDrag>, 'activeKey' | 'anyFree' | 'bound' | 'handle' | 'magnetState' | 'sectors' | 'snapPulse'>
  & { conflicting: boolean; reminderOnly: boolean; displayDur?: number };

export function HabitDialArtwork({
  activeKey, anyFree, bound, conflicting, displayDur, habitDurationMin, habitMagnet,
  handle, magnetState, reminderOnly, sectors, snapPulse,
}: HabitDialArtworkProps) {
  const reduced = useReducedMotion();
  const hatchId = useId();
  const handleColor = conflicting ? CONFLICT : 'var(--dr-aqua)';
  const hdeg = minToDeg(handle.min);
  const hp = pt(R_HANDLE, hdeg);
  const hl = pt(R_HUB, hdeg);
  const linked = Boolean(bound || habitMagnet);
  const arcDur = displayDur ?? habitDurationMin;
  // The part of the habit's own start -> end span inside a wall: exactly what the verdict flags, in warning tone.
  const hits = conflicting && !anyFree && !reminderOnly
    ? wallOverlaps(habitSpan(handle.min, arcDur, handle.side), conflictWalls(magnetState.bands, magnetState.arcs))
    : [];

  return (
    <svg viewBox={`0 0 ${V} ${V}`} className="absolute inset-0 w-full h-full" aria-hidden>
      <defs>
        <pattern id={hatchId} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="6" height="6" fill="var(--dr-dial-notch)" />
          <line x1="0" y1="0" x2="0" y2="6" stroke="var(--text-muted)" strokeWidth="1" strokeOpacity="0.35" />
        </pattern>
      </defs>
      <circle cx={C} cy={C} r={R_HANDLE} fill="none" stroke="var(--text-muted)" strokeOpacity="0.14" strokeWidth="1" />
      <g opacity={anyFree ? 0.35 : 1}>
        {sectors.map((s) => {
          const on = s.key === activeKey;
          return (
            <path
              key={`${s.key}:${s.start}`}
              d={minArcPath(s.from, s.to)}
              fill={on ? 'var(--dr-aqua)' : 'var(--dr-track)'}
              fillOpacity={on ? 0.16 : 1}
              style={reduced ? undefined : { transition: 'fill-opacity 220ms ease-out' }}
            />
          );
        })}
        {sectors.length > 1 && sectors.map((s) => {
          const deg = minToDeg(s.from);
          const a = pt(R_IN, deg);
          const b = pt(R_OUT, deg);
          return <line key={`seam:${s.key}:${s.start}`} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--dr-hairline)" strokeWidth="1" />;
        })}
      </g>
      <HabitDialWallLayer bands={magnetState.bands} hatchId={hatchId} />
      <HabitDialPrayerLayer arcs={magnetState.arcs} period={habitMagnet?.period} hatchId={hatchId} />
      {magnetState.sessions.map((session) => {
        const key = `sun-${session.id}` as const;
        const on = habitMagnet?.period === key || bound?.key === key || bound?.key === `${key}-end`;
        const end = session.endMinutes ?? session.startMinutes;
        return (
          <path key={key} d={ringArc(SUN_ARC_R, session.startMinutes, end)} fill="none" stroke={on ? 'var(--dr-aqua)' : 'var(--text-muted)'} strokeWidth="2" strokeOpacity={on ? 1 : 0.5} strokeLinecap="round" />
        );
      })}
      {[3, 9, 15, 21].map((h) => {
        const deg = minToDeg(h * 60);
        const a = pt(R_TICK_IN, deg);
        const b = pt(R_TICK_OUT, deg);
        return <line key={h} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--text-muted)" strokeOpacity="0.45" strokeWidth="1" />;
      })}
      {HOUR_LABELS.map(({ h, t }) => {
        const p = pt(h === 18 ? 149.5 : 146, minToDeg(h * 60));
        return <text key={h} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central" fontSize="11" fontWeight="700" fill="var(--text-muted)">{t}</text>;
      })}
      {!anyFree && !reminderOnly && (
        <g fill="none" stroke="var(--dr-aqua)">
          <path d={durationArc(handle.min, arcDur, handle.side)} strokeWidth="3" />
          {conflicting && hits.map((h) => (
            <path key={h.from} d={ringArc(R_HANDLE, h.from, h.to)} stroke={CONFLICT} strokeWidth="3" />
          ))}
        </g>
      )}
      {linked && snapPulse > 0 && !reduced && (
        <motion.circle key={snapPulse} cx={hp.x} cy={hp.y} fill="none" stroke={handleColor} strokeWidth="2" initial={{ r: 9, opacity: 0.75 }} animate={{ r: 14, opacity: 0 }} transition={{ duration: 0.24, ease: 'easeOut' }} />
      )}
      <g opacity={anyFree ? 0.3 : 1}>
        <line x1={hl.x} y1={hl.y} x2={hp.x} y2={hp.y} stroke={handleColor} strokeOpacity="0.45" strokeWidth="1.5" />
        <circle cx={hp.x} cy={hp.y} r="9" fill={handleColor} stroke="var(--dr-dial-notch)" strokeWidth="2.5" />
      </g>
    </svg>
  );
}
