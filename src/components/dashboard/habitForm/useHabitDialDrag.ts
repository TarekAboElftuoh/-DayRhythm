import type React from 'react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DYNAMIC_HABIT_ANCHOR_LABELS } from '../../../engines/lifeRhythmEngine';
import { haptic } from '../../../services/hapticBridge';
import { setHighRefreshHint } from '../../../services/nativeBridgeTypes';
import type { DashboardController } from '../useDashboardController';
import { useHabitMagnets, type HabitMagnetProps } from './useHabitMagnets';
import {
  dialAnchorAt, dialHandle, DUR_MAX, DUR_MIN, edgeKey, holdsDialLink, parseMin, polarFromRect, pressIsForHandle,
  R_HUB, R_IN, R_OUT, SECTOR_EDGE, SNAP, to24, type HabitConflictInfo, type Magnet, type Sector,
} from './radialDialMath';
import {
  buildDialMagnets, buildDialSectorRuns, buildDialSectors, computeDurationDragValue,
  isNearDialHandle, linkedDialMin, resolveDialTimeTarget, snapDialDuration, wrapDayMin,
} from './habitDialMath';
import { rangedDurationMin } from './habitSubmit';

export type RadialDialProps = Pick<
  DashboardController,
  | 'habitAnchor' | 'setHabitAnchor' | 'habitDurationMin' | 'setHabitDurationMin'
  | 'habitFixedTime24' | 'setHabitFixedTime24' | 'prayers' | 'dailyRhythmPlan'
  | 'lifeProfile' | 'habitConflict' | 'sunlightSessions'
> & HabitMagnetProps;

/** Computes radial dial sectors/magnets and handles 5-min snap time + duration drag/key interactions. */
export function useHabitDialDrag(props: RadialDialProps & { reminderOnly?: boolean }) {
  const magnetState = useHabitMagnets(props);
  const {
    habitAnchor, setHabitAnchor, habitDurationMin, setHabitDurationMin,
    habitFixedTime24, setHabitFixedTime24, prayers, dailyRhythmPlan,
    lifeProfile, habitConflict, habitMagnet, setHabitMagnet, reminderOnly,
  } = props;
  const dialRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    sx: number; sy: number; moved: boolean; tapOk: boolean; downMin: number; holdLink: boolean;
    snapPin: { key: string; min: number } | null;
  } | null>(null);
  const lastId = useRef('');
  const dialRect = useRef<DOMRect | null>(null);
  const heldEdge = useRef<string | null>(null);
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

  const span = reminderOnly ? 0 : habitDurationMin;
  const magnets = useMemo<Magnet[]>(
    () => buildDialMagnets(prayers, dailyRhythmPlan, lifeProfile, magnetState.sessions, span),
    [prayers, dailyRhythmPlan, lifeProfile, magnetState.sessions, span]
  );

  const sectorRuns = useMemo(
    () => buildDialSectorRuns(prayers, dailyRhythmPlan),
    [prayers, dailyRhythmPlan]
  );

  const sectors = useMemo<Sector[]>(
    () => buildDialSectors(sectorRuns, prayers, dailyRhythmPlan, lifeProfile, span),
    [sectorRuns, prayers, dailyRhythmPlan, lifeProfile, span]
  );

  const anyFree = habitAnchor === 'any-free-slot';
  const fixedMin = parseMin(habitFixedTime24);
  const repOfAnchor = sectors.find((s) => s.key === habitAnchor)?.rep ?? 8 * 60;
  const bound = !anyFree && !habitMagnet && fixedMin === null ? magnets.find((m) => m.key === habitAnchor) ?? null : null;
  const linkedMin = linkedDialMin(magnetState.slot, habitMagnet, magnetState.sessions);
  const curMin = linkedMin ?? fixedMin ?? bound?.min ?? repOfAnchor;
  const activeKey = anyFree ? null : bound ? bound.key : dialAnchorAt(curMin, prayers, dailyRhythmPlan);
  const activeMeta = activeKey ? DYNAMIC_HABIT_ANCHOR_LABELS[activeKey] : DYNAMIC_HABIT_ANCHOR_LABELS['any-free-slot'];
  const slot = magnetState.slot;
  const displayDur = reminderOnly ? 0 : slot && slot.endMin > slot.startMin ? slot.endMin - slot.startMin : span;
  const handle = dialHandle(curMin, displayDur, habitMagnet?.edge, fixedMin === null ? habitAnchor : null);

  const setTime = (raw: number) => {
    const pin = drag.current?.snapPin;
    const edges = pin
      ? magnetState.edges.map((e) => (edgeKey(e) === pin.key ? { ...e, min: pin.min } : e))
      : magnetState.edges;
    const res = resolveDialTimeTarget({ raw, edges, heldEdge: heldEdge.current, prayers, dailyRhythmPlan });
    if (res.kind === 'edge') {
      if (heldEdge.current === res.key) return;
      heldEdge.current = res.key;
      if (drag.current) drag.current.snapPin = { key: res.key, min: res.edge.min };
      lastId.current = '';
      magnetState.link({ period: res.edge.period, edge: res.edge.edge });
      setSnapPulse((n) => n + 1);
      haptic('click');
      return;
    }
    heldEdge.current = null;
    if (drag.current) drag.current.snapPin = null;
    if (res.id === lastId.current && !anyFree) return;
    lastId.current = res.id;
    setHabitMagnet(null);
    setHabitFixedTime24(to24(res.minute));
    setHabitAnchor(res.anchor);
    haptic('tick');
  };

  const snapSector = (s: Sector) => {
    // Before-sleep: the tap lands on the same single edge a drag snaps to, never on a nearby anchor point.
    const edge = SECTOR_EDGE[s.key];
    if (edge) { lastId.current = ''; magnetState.link(edge); haptic('tick'); return; }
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

  /** Icon buttons keep their taps, but never swallow a press meant for the handle. */
  const onIconDown = (e: React.PointerEvent) => {
    if (anyFree || !pressIsForHandle(polarFromRect(dialRef.current!.getBoundingClientRect(), e.clientX, e.clientY), handle.min)) e.stopPropagation();
  };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    dialRect.current = dialRef.current!.getBoundingClientRect();
    const p = polar(e.clientX, e.clientY);
    if (p.radius < R_HUB) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    heldEdge.current = habitMagnet ? edgeKey(habitMagnet) : null;
    lastId.current = '';
    const nearHandle = isNearDialHandle(p.min, handle.min, anyFree);
    const holdLink = nearHandle && holdsDialLink(habitMagnet?.period, p.min, p.min);
    drag.current = {
      sx: e.clientX, sy: e.clientY, moved: false,
      tapOk: p.radius >= R_IN && p.radius <= R_OUT && !nearHandle,
      downMin: p.min, holdLink, snapPin: null,
    };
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
    const k = dialAnchorAt(wrapDayMin(Math.floor(min)), prayers, dailyRhythmPlan);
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
    const next = snapDialDuration(v);
    // A range lasts today's gap: a drag or key must not rewrite the number hidden behind it.
    if (rangedDurationMin(habitMagnet, slot) !== null) return;
    if (next !== habitDurationMin) { setHabitDurationMin(next); haptic('tick'); }
  };
  const onDurDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    durDrag.current = { x: e.clientX, y: e.clientY, v: habitDurationMin };
    setRefreshHint(true);
  };
  const onDurMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const g = durDrag.current;
    if (g) setDur(computeDurationDragValue(g.v, g.x, g.y, e.clientX, e.clientY));
  };
  const onDurUp = () => { durDrag.current = null; setRefreshHint(false); };
  const onDurKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const up = e.key === 'ArrowRight' || e.key === 'ArrowUp';
    const down = e.key === 'ArrowLeft' || e.key === 'ArrowDown';
    if (!up && !down) return;
    e.preventDefault();
    setDur(habitDurationMin + (up ? DUR_MIN : -DUR_MIN));
  };
  /** The + and - taps: the next multiple of five, which a one-minute drag may have left. */
  const bumpDur = (dir: 1 | -1) => setDur(Math.min(DUR_MAX, Math.max(DUR_MIN, dir > 0
    ? Math.floor(habitDurationMin / SNAP) * SNAP + SNAP : Math.ceil(habitDurationMin / SNAP) * SNAP - SNAP)));
  const onDialKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const up = e.key === 'ArrowRight' || e.key === 'ArrowUp';
    const down = e.key === 'ArrowLeft' || e.key === 'ArrowDown';
    if (!up && !down) return;
    e.preventDefault();
    const step = e.shiftKey ? 30 : SNAP;
    setTime(wrapDayMin(handle.min + (up ? step : -step)));
  };
  const selectAnyFree = () => {
    setHabitMagnet(null);
    setHabitAnchor('any-free-slot');
    setHabitFixedTime24('');
    lastId.current = '';
    haptic('tick');
  };

  return {
    magnetState, dialRef, isDragging, snapPulse, conflict, magnets, sectors, anyFree, bound, curMin,
    displayDur, handle, activeKey, activeMeta, snapSector, jumpToSuggestion, onIconDown, onDown, onMove, onUp, onCancel, onDialKey,
    onDurDown, onDurMove, onDurUp, onDurKey, bumpDur, selectAnyFree,
  };
}
