import type { DynamicHabitAnchor, HabitMagnet, LifeProfile, PrayerTimeItem } from '../../../types/dayrhythm';
import { getHabitAnchorWindow } from '../../../engines/lifeRhythmEngine';
import { anchorWindowStart } from '../../../engines/rhythm/habitAnchors';
import type { DashboardController } from '../useDashboardController';
import {
  clamp, dialAnchorAt, dialHandle, DRAG_ANCHOR_KEYS, DUR_MAX, DUR_MIN,
  edgeKey, MAGNET_KEYS, nearestEdge, nearestMagnet, SNAP, type Magnet, type Sector,
} from './radialDialMath';

export type DialPlan = DashboardController['dailyRhythmPlan'];
export type DialSunlight = DashboardController['sunlightSessions'];
export type SectorRun = { key: DynamicHabitAnchor; start: number; end: number };
export type DialEdgeTargets = Parameters<typeof nearestEdge>[1];
export type DialEdgeMatch = NonNullable<ReturnType<typeof nearestEdge>>;

export type DialTimeResolution =
  | { kind: 'edge'; key: string; edge: DialEdgeMatch }
  | { kind: 'magnet'; id: string; key: DynamicHabitAnchor }
  | { kind: 'minute'; id: string; minute: number; anchor: DynamicHabitAnchor };

export function wrapDayMin(raw: number): number {
  return ((raw % 1440) + 1440) % 1440;
}

/**
 * Dial start minute of a linked anchor. An unavailable sun session (cloudy, off, or paused today)
 * carries a placeholder slot at minute 0..dur: fall back to the session's nominal boundary so the
 * clock face shows the real start time and `dialHandle` pins the handle onto the sun dot.
 */
export function linkedDialMin(
  slot: { startMin: number; endMin?: number; blocked?: { kind: string } | null } | undefined,
  magnet: Pick<HabitMagnet, 'period' | 'edge' | 'offsetMin'> | null,
  sessions: ReadonlyArray<{ id: string; startMinutes: number; endMinutes?: number; snoozeMin?: number }>
): number | null {
  if (!slot) return null;
  if (slot.blocked?.kind !== 'anchor_unavailable') return wrapDayMin(slot.startMin);
  const sun = magnet?.period.startsWith('sun-') ? sessions.find((x) => x.id === magnet.period.slice(4)) : undefined;
  if (!sun) return null;
  const offset = magnet!.offsetMin ?? 0;
  const dur = Math.max(0, (slot.endMin ?? slot.startMin) - slot.startMin);
  if (magnet!.edge === 'before') {
    return wrapDayMin(sun.startMinutes - (sun.snoozeMin ?? 0) - offset - dur);
  }
  return wrapDayMin((sun.endMinutes ?? sun.startMinutes) + offset);
}

export function buildDialMagnets(
  prayers: PrayerTimeItem[], dailyRhythmPlan: DialPlan, lifeProfile: LifeProfile,
  sunlightSessions: DialSunlight, habitDurationMin: number
): Magnet[] {
  return MAGNET_KEYS.flatMap((key) => {
    // A sun session missing from the list is switched off: it offers no magnet.
    if (sunlightSessions && key.startsWith('sun-') && !sunlightSessions.some((s) => key.replace(/-end$/, '') === `sun-${s.id}`)) return [];
    const w = getHabitAnchorWindow(key, prayers, dailyRhythmPlan, lifeProfile, sunlightSessions, habitDurationMin);
    return w ? [{ key, min: wrapDayMin(Math.round(anchorWindowStart(w, habitDurationMin))) }] : [];
  });
}

export function buildDialSectorRuns(prayers: PrayerTimeItem[], dailyRhythmPlan: DialPlan): SectorRun[] {
  const runs: SectorRun[] = [];
  for (let m = 0; m < 1440; m += SNAP) {
    const k = dialAnchorAt(m, prayers, dailyRhythmPlan);
    const last = runs[runs.length - 1];
    if (last?.key === k) last.end = m + SNAP;
    else runs.push({ key: k, start: m, end: m + SNAP });
  }
  const head = runs[0], tail = runs[runs.length - 1];
  if (runs.length > 1 && head.key === tail.key) { runs.shift(); tail.end = 1440 + head.end; }
  return runs;
}

/** First minute of the run's period inside the 5-min bracket before `start` (the exact switch minute). */
function exactStart(key: DynamicHabitAnchor, start: number, prayers: PrayerTimeItem[], plan: DialPlan): number {
  for (let m = start - SNAP + 1; m <= start; m++) if (dialAnchorAt(wrapDayMin(m), prayers, plan) === key) return m;
  return start;
}
/** First minute after the run's period inside the 5-min bracket before `end`. */
function exactEnd(key: DynamicHabitAnchor, end: number, prayers: PrayerTimeItem[], plan: DialPlan): number {
  for (let m = end - SNAP + 1; m <= end; m++) if (dialAnchorAt(wrapDayMin(m), prayers, plan) !== key) return m;
  return end;
}

export function buildDialSectors(
  sectorRuns: SectorRun[], prayers: PrayerTimeItem[], dailyRhythmPlan: DialPlan,
  lifeProfile: LifeProfile, habitDurationMin: number
): Sector[] {
  const seen = new Set<DynamicHabitAnchor>();
  const exact = sectorRuns.length > 1;
  return sectorRuns.map(({ key, start, end }) => {
    const primary = !seen.has(key);
    seen.add(key);
    const w = getHabitAnchorWindow(key, prayers, dailyRhythmPlan, lifeProfile);
    const raw = w ? anchorWindowStart(w, habitDurationMin) : start;
    const at = end > 1440 && raw < start ? raw + 1440 : raw;
    // End-hugging anchors round down, so the habit never grows into the prayer guard.
    const rep = wrapDayMin(clamp((w?.preferEnd ? Math.floor : Math.round)(at / SNAP) * SNAP, start, end - SNAP));
    const from = exact ? exactStart(key, start, prayers, dailyRhythmPlan) : start;
    const to = exact ? exactEnd(key, end, prayers, dailyRhythmPlan) : end;
    return { key, start, end, from, to, rep, primary };
  });
}

export function resolveDialTimeTarget(params: {
  raw: number;
  edges: DialEdgeTargets;
  heldEdge: string | null;
  magnets: Magnet[];
  span: number;
  heldMagnet: string | null;
  prayers: PrayerTimeItem[];
  dailyRhythmPlan: DialPlan;
}): DialTimeResolution {
  const wrapped = wrapDayMin(params.raw);
  const edge = nearestEdge(wrapped, params.edges, params.heldEdge);
  if (edge) return { kind: 'edge', key: edgeKey(edge), edge };

  // Drag magnets sit where the handle will: before-sleep on the habit's end.
  const targets = params.magnets
    .filter((m) => DRAG_ANCHOR_KEYS.includes(m.key))
    .map((m) => ({ key: m.key, min: dialHandle(m.min, params.span, undefined, m.key).min }));
  const mag = nearestMagnet(wrapped, targets, params.heldMagnet);
  if (mag) return { kind: 'magnet', id: `m:${mag.key}`, key: mag.key };

  const minute = wrapDayMin(Math.round(wrapped / SNAP) * SNAP);
  return { kind: 'minute', id: `t:${minute}`, minute, anchor: dialAnchorAt(minute, params.prayers, params.dailyRhythmPlan) };
}

export function isNearDialHandle(pointerMin: number, handleMin: number, anyFree: boolean): boolean {
  if (anyFree) return false;
  const gap = Math.abs(pointerMin - handleMin);
  return Math.min(gap, 1440 - gap) < 60;
}

export function snapDialDuration(rawDurationMin: number): number {
  return clamp(Math.round(rawDurationMin / DUR_MIN) * DUR_MIN, DUR_MIN, DUR_MAX);
}

export function computeDurationDragValue(startV: number, startX: number, startY: number, cx: number, cy: number): number {
  return startV + ((cx - startX) - (cy - startY)) / 5;
}
