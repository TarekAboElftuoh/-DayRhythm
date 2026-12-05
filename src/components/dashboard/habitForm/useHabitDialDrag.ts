import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { DynamicHabitAnchor } from '../../../types/dayrhythm';
import { DYNAMIC_HABIT_ANCHOR_LABELS, getHabitAnchorWindow } from '../../../engines/lifeRhythmEngine';
import { anchorWindowStart } from '../../../engines/rhythm/habitAnchors';
import { haptic } from '../../../services/hapticBridge';
import { setHighRefreshHint } from '../../../services/nativeBridgeTypes';
import type { DashboardController } from '../useDashboardController';
import { useHabitMagnets, type HabitMagnetProps } from './useHabitMagnets';
import {
  clamp,
  dialAnchorAt,
  dialHandle,
  DRAG_ANCHOR_KEYS,
  DUR_MAX,
  DUR_MIN,
  edgeKey,
  holdsDialLink,
  MAGNET_KEYS,
  nearestEdge,
  nearestMagnet,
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
> & HabitMagnetProps;

/** Computes radial dial sectors/magnets and handles 5-min snap time + duration drag/key interactions. */
export function useHabitDialDrag(props: RadialDialProps & { reminderOnly?: boolean }) {
  const magnetState = useHabitMagnets(props);
  const {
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
    habitMagnet,
    setHabitMagnet,
    reminderOnly,
  } = props;
  const dialRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ sx: number; sy: number; moved: boolean; tapOk: boolean; downMin: number; holdLink: boolean } | null>(null);
  const lastId = useRef('');
  const dialRect = useRef<DOMRect | null>(null);
  const heldEdge = useRef<string | null>(null);
  const heldMagnet = useRef<string | null>(null);
  const durDrag = useRef<{ x: number; y: number; v: number } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [snapPulse, setSnapPulse] = useState(0);
  const highRefreshRef = useRef(false);
  const setRefreshHint = useCallback((active: boolean) => {
    if (highRefreshRef.current === active) return;
    highRefreshRef.current = active;
    setHighRefreshHint(active);
  }, []);
  useEffect(() => () => setRefreshHint(false), [setRefreshHint]);
  const conflict: HabitConflictInfo = habitConflict;

  const magnets = useMemo<Magnet[]>(
    () =>
      MAGNET_KEYS.flatMap((key) => {
        const w = getHabitAnchorWindow(key, prayers, dailyRhythmPlan, lifeProfile, sunlightSessions, habitDurationMin);
        return w ? [{ key, min: ((Math.round(anchorWindowStart(w, habitDurationMin)) % 1440) + 1440) % 1440 }] : [];
      }),
    [prayers, dailyRhythmPlan, lifeProfile, sunlightSessions, habitDurationMin]
  );

  const sectorRuns = useMemo(() => {
    const runs = new Map<DynamicHabitAnchor, { start: number; end: number }>();
    for (let m = 0; m < 1440; m += SNAP) {
      const k = dialAnchorAt(m, prayers, dailyRhythmPlan);
      const r = runs.get(k);
      if (r) r.end = m + SNAP;
      else runs.set(k, { start: m, end: m + SNAP });
    }
    return [...runs.entries()].map(([key, run]) => ({ key, ...run }));
  }, [prayers, dailyRhythmPlan]);

  const sectors = useMemo<Sector[]>(() => {
    return sectorRuns.map(({ key, start, end }) => {
      const w = getHabitAnchorWindow(key, prayers, dailyRhythmPlan, lifeProfile);
      const at = w ? anchorWindowStart(w, habitDurationMin) : start;
      // End-hugging anchors round down, so the habit never grows into the prayer guard.
      const rep = clamp((w?.preferEnd ? Math.floor : Math.round)(at / SNAP) * SNAP, start, end - SNAP);
      return { key, start, end, rep };
    });
  }, [sectorRuns, prayers, dailyRhythmPlan, lifeProfile, habitDurationMin]);

  const anyFree = habitAnchor === 'any-free-slot';
  const fixedMin = parseMin(habitFixedTime24);
  const repOfAnchor = sectors.find((s) => s.key === habitAnchor)?.rep ?? 8 * 60;
  const bound = !anyFree && !habitMagnet && fixedMin === null ? magnets.find((m) => m.key === habitAnchor) ?? null : null;
  const linkedMin = magnetState.slot ? ((magnetState.slot.startMin % 1440) + 1440) % 1440 : null;
  const curMin = linkedMin ?? fixedMin ?? bound?.min ?? repOfAnchor;
  const activeKey = anyFree ? null : bound ? bound.key : dialAnchorAt(curMin, prayers, dailyRhythmPlan);
  const activeMeta = activeKey ? DYNAMIC_HABIT_ANCHOR_LABELS[activeKey] : DYNAMIC_HABIT_ANCHOR_LABELS['any-free-slot'];
  const span = reminderOnly ? 0 : habitDurationMin;
  const slot = magnetState.slot;
  const handle = dialHandle(curMin, slot ? slot.endMin - slot.startMin : span, habitMagnet?.edge, fixedMin === null ? habitAnchor : null);

  const setTime = (raw: number) => {
    const wrapped = ((raw % 1440) + 1440) % 1440;
    const edge = nearestEdge(wrapped, magnetState.edges, heldEdge.current);
    if (edge) {
      const key = edgeKey(edge);
      if (heldEdge.current === key) return;
      heldEdge.current = key;
      heldMagnet.current = null;
      lastId.current = '';
      magnetState.link({ period: edge.period, edge: edge.edge });
      setSnapPulse((n) => n + 1);
      haptic('click');
      return;
    }
    heldEdge.current = null;
    // Drag magnets sit where the handle will: before-sleep on the habit's end.
    const targets = magnets
      .filter((m) => DRAG_ANCHOR_KEYS.includes(m.key))
      .map((m) => ({ key: m.key, min: dialHandle(m.min, span, undefined, m.key).min }));
    const mag = nearestMagnet(wrapped, targets, heldMagnet.current);
    heldMagnet.current = mag?.key ?? null;
    const t = ((Math.round(wrapped / SNAP) * SNAP) % 1440 + 1440) % 1440;
    const id = mag ? `m:${mag.key}` : `t:${t}`;
    if (id === lastId.current && !anyFree) return;
    lastId.current = id;
    setHabitMagnet(null);
    if (mag) {
      setHabitFixedTime24('');
      setHabitAnchor(mag.key);
      setSnapPulse((n) => n + 1);
      haptic('click');
    } else {
      setHabitFixedTime24(to24(t));
      setHabitAnchor(dialAnchorAt(t, prayers, dailyRhythmPlan));
      haptic('tick');
    }
  };

  const snapSector = (s: Sector) => {
    setHabitMagnet(null);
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
    setHabitMagnet(null);
    setHabitFixedTime24(t);
    setHabitAnchor(dialAnchorAt(m, prayers, dailyRhythmPlan));
    haptic('click');
  };

  const polar = (cx: number, cy: number) => polarFromRect(dialRect.current ?? dialRef.current!.getBoundingClientRect(), cx, cy);

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dialRect.current = dialRef.current!.getBoundingClientRect();
    const p = polar(e.clientX, e.clientY);
    if (p.radius < R_HUB) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    heldEdge.current = habitMagnet ? edgeKey(habitMagnet) : null;
    heldMagnet.current = bound?.key ?? null;
    lastId.current = '';
    const gap = Math.abs(p.min - handle.min);
    const nearHandle = !anyFree && Math.min(gap, 1440 - gap) < 60;
    const holdLink = nearHandle && holdsDialLink(habitMagnet?.period, p.min, p.min);
    drag.current = { sx: e.clientX, sy: e.clientY, moved: false, tapOk: p.radius >= R_IN && p.radius <= R_OUT && !nearHandle, downMin: p.min, holdLink };
    setIsDragging(true);
    setRefreshHint(true);
    if (!drag.current.tapOk && !holdLink) setTime(p.min);
  };
  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    if (!g) return;
    if (!g.moved && Math.hypot(e.clientX - g.sx, e.clientY - g.sy) < 5) return;
    g.moved = true;
    const { min } = polar(e.clientX, e.clientY);
    if (g.holdLink && holdsDialLink(habitMagnet?.period, g.downMin, min)) return;
    g.holdLink = false;
    setTime(min);
  };
  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = drag.current;
    drag.current = null;
    setIsDragging(false);
    setRefreshHint(false);
    const { min } = polar(e.clientX, e.clientY);
    dialRect.current = null;
    if (!g || g.moved || !g.tapOk) return;
    const k = dialAnchorAt(Math.floor(min / SNAP) * SNAP, prayers, dailyRhythmPlan);
    const s = sectors.find((x) => x.key === k);
    if (s) snapSector(s);
  };
  const onCancel = () => {
    drag.current = null;
    durDrag.current = null;
    dialRect.current = null;
    setIsDragging(false);
    setRefreshHint(false);
  };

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
    setRefreshHint(true);
  };
  const onDurMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = durDrag.current;
    if (!g) return;
    setDur(g.v + ((e.clientX - g.x) - (e.clientY - g.y)) / 5);
  };
  const onDurUp = () => { durDrag.current = null; setRefreshHint(false); };
  const onDurKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const up = e.key === 'ArrowRight' || e.key === 'ArrowUp';
    const down = e.key === 'ArrowLeft' || e.key === 'ArrowDown';
    if (!up && !down) return;
    e.preventDefault();
    setDur(habitDurationMin + (up ? DUR_MIN : -DUR_MIN));
  };

  const selectAnyFree = () => {
    setHabitMagnet(null);
    setHabitAnchor('any-free-slot');
    setHabitFixedTime24('');
    lastId.current = '';
    haptic('tick');
  };

  return {
    magnetState,
    dialRef,
    isDragging,
    snapPulse,
    conflict,
    magnets,
    sectors,
    anyFree,
    bound,
    curMin,
    handle,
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
