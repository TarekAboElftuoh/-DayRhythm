import type React from 'react';
import { useMemo, useRef } from 'react';
import type { DynamicHabitAnchor } from '../../../types/dayrhythm';
import { DYNAMIC_HABIT_ANCHOR_LABELS, getHabitAnchorWindow, mapMinutesToHabitAnchor } from '../../../engines/lifeRhythmEngine';
import { getDialMagnetMin } from '../../../engines/rhythm/sunAnchors';
import { haptic } from '../../../services/hapticBridge';
import type { DashboardController } from '../useDashboardController';
import {
  clamp,
  DUR_MAX,
  DUR_MIN,
  MAGNET,
  MAGNET_KEYS,
  parseMin,
  polarFromRect,
  R_HUB,
  R_IN,
  R_OUT,
  SNAP,
  to24,
  type HabitConflictInfo,
  type Magnet,
  type Sector,
} from './radialDialMath';

export type RadialDialProps = Pick<
  DashboardController,
  | 'habitAnchor'
  | 'setHabitAnchor'
  | 'habitDurationMin'
  | 'setHabitDurationMin'
  | 'habitFixedTime24'
  | 'setHabitFixedTime24'
  | 'prayers'
  | 'dailyRhythmPlan'
  | 'lifeProfile'
  | 'habitConflict'
  | 'sunlightSessions'
>;

/** Computes radial dial sectors/magnets and handles 5-min snap time + duration drag/key interactions. */
export function useHabitDialDrag({
  habitAnchor,
  setHabitAnchor,
  habitDurationMin,
  setHabitDurationMin,
  habitFixedTime24,
  setHabitFixedTime24,
  prayers,
  dailyRhythmPlan,
  lifeProfile,
  habitConflict,
  sunlightSessions,
}: RadialDialProps) {
  const dialRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ sx: number; sy: number; moved: boolean; tapOk: boolean } | null>(null);
  const lastId = useRef('');
  const durDrag = useRef<{ x: number; y: number; v: number } | null>(null);
  const conflict: HabitConflictInfo = habitConflict;

  const magnets = useMemo<Magnet[]>(
    () =>
      MAGNET_KEYS.flatMap((key) => {
        const w = getHabitAnchorWindow(key, prayers, dailyRhythmPlan, lifeProfile, sunlightSessions);
        return w ? [{ key, min: ((Math.round(getDialMagnetMin(key, w.ideal)) % 1440) + 1440) % 1440 }] : [];
      }),
    [prayers, dailyRhythmPlan, lifeProfile, sunlightSessions]
  );

  const sectors = useMemo<Sector[]>(() => {
    const runs = new Map<DynamicHabitAnchor, { start: number; end: number }>();
    for (let m = 0; m < 1440; m += SNAP) {
      const k = mapMinutesToHabitAnchor(m, prayers, dailyRhythmPlan);
      const r = runs.get(k);
      if (r) r.end = m + SNAP;
      else runs.set(k, { start: m, end: m + SNAP });
    }
    return [...runs.entries()].map(([key, { start, end }]) => {
      const ideal = getHabitAnchorWindow(key, prayers, dailyRhythmPlan, lifeProfile)?.ideal ?? start;
      const rep = clamp(Math.round(ideal / SNAP) * SNAP, start, end - SNAP);
      return { key, start, end, rep };
    });
  }, [prayers, dailyRhythmPlan, lifeProfile]);

  const anyFree = habitAnchor === 'any-free-slot';
  const fixedMin = parseMin(habitFixedTime24);
  const repOfAnchor = sectors.find((s) => s.key === habitAnchor)?.rep ?? 8 * 60;
  const bound = !anyFree && fixedMin === null ? magnets.find((m) => m.key === habitAnchor) ?? null : null;
  const curMin = fixedMin ?? bound?.min ?? repOfAnchor;
  const activeKey = anyFree ? null : bound ? bound.key : mapMinutesToHabitAnchor(curMin, prayers, dailyRhythmPlan);
  const activeMeta = activeKey ? DYNAMIC_HABIT_ANCHOR_LABELS[activeKey] : DYNAMIC_HABIT_ANCHOR_LABELS['any-free-slot'];

  const setTime = (raw: number) => {
    const wrapped = ((raw % 1440) + 1440) % 1440;
    let mag: Magnet | null = null;
    let best = MAGNET + 1;
    for (const m of magnets) {
      const d = Math.abs(wrapped - m.min);
      const dist = Math.min(d, 1440 - d);
      if (dist <= MAGNET && dist < best) { best = dist; mag = m; }
    }
    const t = ((Math.round(wrapped / SNAP) * SNAP) % 1440 + 1440) % 1440;
    const id = mag ? `m:${mag.key}` : `t:${t}`;
    if (id === lastId.current && !anyFree) return;
    lastId.current = id;
    if (mag) {
      setHabitFixedTime24('');
      setHabitAnchor(mag.key);
      haptic('click');
    } else {
      setHabitFixedTime24(to24(t));
      setHabitAnchor(mapMinutesToHabitAnchor(t, prayers, dailyRhythmPlan));
      haptic('tick');
    }
  };

  const snapSector = (s: Sector) => {
    const mag = magnets.find((m) => m.key === s.key);
    if (mag) {
      lastId.current = `m:${mag.key}`;
      setHabitFixedTime24('');
      setHabitAnchor(mag.key);
    } else {
      lastId.current = `t:${s.rep}`;
      setHabitFixedTime24(to24(s.rep));
      setHabitAnchor(s.key);
    }
    haptic('tick');
  };

  const jumpToSuggestion = () => {
    const t = conflict.suggestedTime24;
    const m = t ? parseMin(t) : null;
    if (!t || m === null) return;
    lastId.current = `t:${m}`;
    setHabitFixedTime24(t);
    setHabitAnchor(mapMinutesToHabitAnchor(m, prayers, dailyRhythmPlan));
    haptic('click');
  };

  const polar = (cx: number, cy: number) => polarFromRect(dialRef.current!.getBoundingClientRect(), cx, cy);

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const p = polar(e.clientX, e.clientY);
    if (p.radius < R_HUB) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    const gap = Math.abs(p.min - curMin);
    const nearHandle = !anyFree && Math.min(gap, 1440 - gap) < 60;
    drag.current = { sx: e.clientX, sy: e.clientY, moved: false, tapOk: p.radius >= R_IN && p.radius <= R_OUT && !nearHandle };
    if (!drag.current.tapOk) setTime(p.min);
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g) return;
    if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 5) return;
    g.moved = true;
    setTime(polar(e.clientX, e.clientY).min);
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    drag.current = null;
    if (!g || g.moved || !g.tapOk) return;
    const k = mapMinutesToHabitAnchor(Math.floor(polar(e.clientX, e.clientY).min / SNAP) * SNAP, prayers, dailyRhythmPlan);
    const s = sectors.find((x) => x.key === k);
    if (s) snapSector(s);
  };
  const onCancel = () => { drag.current = null; };

  const setDur = (v: number) => {
    const next = clamp(Math.round(v / DUR_MIN) * DUR_MIN, DUR_MIN, DUR_MAX);
    if (next !== habitDurationMin) {
      setHabitDurationMin(next);
      haptic('tick');
    }
  };
  const onDurDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    durDrag.current = { x: e.clientX, y: e.clientY, v: habitDurationMin };
  };
  const onDurMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = durDrag.current;
    if (!g) return;
    setDur(g.v + ((e.clientX - g.x) - (e.clientY - g.y)) / 5);
  };
  const onDurUp = () => { durDrag.current = null; };
  const onDurKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const up = e.key === 'ArrowRight' || e.key === 'ArrowUp';
    const down = e.key === 'ArrowLeft' || e.key === 'ArrowDown';
    if (!up && !down) return;
    e.preventDefault();
    setDur(habitDurationMin + (up ? DUR_MIN : -DUR_MIN));
  };

  const selectAnyFree = () => {
    setHabitAnchor('any-free-slot');
    setHabitFixedTime24('');
    lastId.current = '';
    haptic('tick');
  };

  return {
    dialRef,
    conflict,
    magnets,
    sectors,
    anyFree,
    bound,
    curMin,
    activeKey,
    activeMeta,
    snapSector,
    jumpToSuggestion,
    onDown,
    onMove,
    onUp,
    onCancel,
    onDurDown,
    onDurMove,
    onDurUp,
    onDurKey,
    selectAnyFree,
  };
}
