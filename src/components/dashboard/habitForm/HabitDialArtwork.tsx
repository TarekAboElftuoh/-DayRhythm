import { m as motion, useReducedMotion } from 'framer-motion';
import { conflictWalls, habitSpan, outsidePrayers, wallOverlaps } from './dialDuration';
import { HabitDialPrayerLayer } from './HabitDialPrayerLayer';
import { HabitDialWallLayer } from './HabitDialWallLayer';
import {
  C, CONFLICT, durationArc, HOUR_LABELS, minArcPath, minToDeg, pt, R_HANDLE, R_HUB, R_IN,
  ringArc, sleepWakeTicks, SUN_ARC_R, TINTS, V,
} from './radialDialMath';
import type { RadialDialProps, useHabitDialDrag } from './useHabitDialDrag';

type HabitDialArtworkProps = Pick<RadialDialProps, 'habitDurationMin' | 'habitMagnet' | 'dailyRhythmPlan'>
  & Pick<ReturnType<typeof useHabitDialDrag>, 'activeKey' | 'anyFree' | 'bound' | 'handle' | 'magnetState' | 'sectors' | 'snapPulse'>
  & { conflicting: boolean; reminderOnly: boolean; displayDur?: number };

export function HabitDialArtwork({
  activeKey, anyFree, bound, conflicting, dailyRhythmPlan, displayDur, habitDurationMin, habitMagnet,
  handle, magnetState, reminderOnly, sectors, snapPulse,
}: HabitDialArtworkProps) {
  const reduced = useReducedMotion();
  const handleColor = conflicting ? CONFLICT : 'var(--dr-aqua)';
  const hdeg = minToDeg(handle.min);
  const hp = pt(R_HANDLE, hdeg);
  const hl = pt(R_HUB, hdeg);
  const linked = Boolean(bound || habitMagnet);
  const arcDur = displayDur ?? habitDurationMin;
  // The part of the habit's own start -> end span inside a wall: exactly what the verdict flags, in amber.
  const hits = conflicting && !anyFree && !reminderOnly
    ? wallOverlaps(habitSpan(handle.min, arcDur, handle.side), conflictWalls(magnetState.bands, magnetState.arcs))
    : [];

  return (
    <svg viewBox={`0 0 ${V} ${V}`} className="absolute inset-0 w-full h-full" aria-hidden>
      <circle cx={C} cy={C} r={R_HANDLE} fill="none" stroke="var(--text-muted)" strokeOpacity="0.14" strokeWidth="1" />
      <g opacity={anyFree ? 0.35 : 1}>
        {sectors.flatMap((s) => {
          const on = s.key === activeKey;
          const tint = TINTS[s.key] ?? '#94a3b8';
          // Prayer blocks are cut out, so each seam beside one lies on that prayer's magnet edge.
          return outsidePrayers(s.from, s.to, magnetState.arcs).map((piece) => (
            <path
              key={`${s.key}:${s.start}:${piece.from}`}
              d={minArcPath(piece.from, piece.to)}
              fill={tint}
              fillOpacity={on ? 0.38 : 0.13}
              stroke={on && conflicting ? CONFLICT : tint}
              strokeOpacity={on ? 0.95 : 0.3}
              strokeWidth={on ? 1.5 : 0.75}
              style={reduced ? undefined : { transition: 'fill-opacity 220ms ease-out, stroke-opacity 220ms ease-out' }}
            />
          ));
        })}
      </g>
      <HabitDialWallLayer bands={magnetState.bands} />
      <HabitDialPrayerLayer arcs={magnetState.arcs} period={habitMagnet?.period} />
      {magnetState.sessions.map((session) => {
        const key = `sun-${session.id}` as const;
        const tint = TINTS[key];
        const on = habitMagnet?.period === key || bound?.key === key || bound?.key === `${key}-end`;
        // Same minutes as the session's magnet edges: "before" is the start less any snooze.
        const start = session.startMinutes - (session.snoozeMin ?? 0);
        const end = session.endMinutes ?? session.startMinutes;
        return (
          <g key={key} opacity={on ? 1 : 0.5}>
            <path d={ringArc(SUN_ARC_R, start, end)} fill="none" stroke={tint} strokeWidth="1.5" strokeLinecap="round" />
          </g>
        );
      })}
      {sleepWakeTicks(dailyRhythmPlan).map((m) => {
        const on = bound?.key === m.key;
        const a = pt(R_HUB + 2, minToDeg(m.min));
        const b = pt(R_IN - 2, minToDeg(m.min));
        return <line key={m.key} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke={TINTS[m.key]} strokeLinecap="round" strokeWidth={on ? 2.5 : 1.5} strokeOpacity={on ? 1 : 0.55} />;
      })}
      {Array.from({ length: 24 }, (_, h) => {
        const deg = minToDeg(h * 60);
        const a = pt(h % 6 === 0 ? 127 : 130, deg);
        const b = pt(134, deg);
        return <line key={h} x1={a.x} y1={a.y} x2={b.x} y2={b.y} stroke="var(--text-muted)" strokeOpacity="0.55" strokeWidth={h % 6 === 0 ? 1.5 : 1} />;
      })}
      {HOUR_LABELS.map(({ h, t }) => {
        // The wider side labels sit at their own radius so all four clear the frame evenly.
        const p = pt(h === 18 ? 149.5 : 146, minToDeg(h * 60));
        return (
          <text key={h} x={p.x} y={p.y} textAnchor="middle" dominantBaseline="central" fontSize="11" fontWeight="700" fill="var(--text-muted)">{t}</text>
        );
      })}
      {!anyFree && !reminderOnly && (
        <g fill="none" stroke="var(--dr-aqua)">
          <path d={durationArc(handle.min, arcDur, handle.side)} strokeWidth="9" strokeOpacity="0.22" />
          <path d={durationArc(handle.min, arcDur, handle.side)} strokeWidth="3" />
          {conflicting && hits.map((h) => (
            <path key={h.from} d={ringArc(R_HANDLE, h.from, h.to)} stroke={CONFLICT} strokeWidth="5" />
          ))}
        </g>
      )}
      {linked && snapPulse > 0 && !reduced && (
        <motion.circle key={snapPulse} cx={hp.x} cy={hp.y} fill="none" stroke={handleColor} strokeWidth="2" initial={{ r: 9, opacity: 0.75 }} animate={{ r: 22, opacity: 0 }} transition={{ duration: 0.42, ease: 'easeOut' }} />
      )}
      <g opacity={anyFree ? 0.3 : 1}>
        <line x1={hl.x} y1={hl.y} x2={hp.x} y2={hp.y} stroke={handleColor} strokeOpacity="0.45" strokeWidth="1.5" />
        {(conflicting || linked) && <circle cx={hp.x} cy={hp.y} r="15" fill={handleColor} fillOpacity={conflicting ? 0.28 : 0.18} />}
        <circle cx={hp.x} cy={hp.y} r="9" fill={handleColor} stroke="var(--dr-dial-notch)" strokeWidth="2.5" />
      </g>
    </svg>
  );
}
