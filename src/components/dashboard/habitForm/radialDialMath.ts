import { absoluteBedtime } from '../../../engines/rhythm/sleepHabitWindow';
import type { DailyRhythmPlan, DynamicHabitAnchor, HabitMagnet, HabitMagnetPeriod, PrayerTimeItem } from '../../../types/dayrhythm';

import { SUN_WINDOW_NAME_AR } from '../../../engines/rhythm/sunAnchors';
import { mapMinutesToHabitAnchor } from '../../../engines/rhythm/timelineHelpers';

export const V = 320;
export const C = V / 2;
export const R_IN = 94;
export const R_OUT = 120;
export const R_ICON = 107;
export const R_HUB = 84;
export const R_HANDLE = 127;
export const SNAP = 5;
export const DUR_MIN = 1;
export const DUR_MAX = 180;
export const MAGNET = 5;
export const CONFLICT = '#f59e0b';
/** Sun sessions ride the handle's own track, so the handle visibly meets their ends. */
export const SUN_ARC_R = R_HANDLE;

export const MAGNET_KEYS: DynamicHabitAnchor[] = [
  'after-wake', 'after-fajr', 'after-dhuhr', 'after-asr', 'after-maghrib', 'after-isha', 'before-sleep',
  'sun-morning', 'sun-noon', 'sun-evening', 'sun-morning-end', 'sun-noon-end', 'sun-evening-end',
];
/**
 * Sleep has one stop on the dial, like prayers and sun sessions: its magnet edge. A drag snaps to it and a tap on
 * before-sleep links it, so the handle never lands 5 min shy of bedtime. After-wake keeps its anchor: the engine
 * pushes it past Suhoor, the Fajr block and post-Fajr rest, onto a drawn boundary, where a raw dawn link could clash.
 */
export const SECTOR_EDGE: Partial<Record<DynamicHabitAnchor, HabitMagnet>> = {
  'before-sleep': { period: 'sleep', edge: 'before' },
};
/** Radius of the prayer rim, in the gap between the hub and the sector ring. */
export const R_RIM = 89;
/** A held magnet edge lets go only beyond this many minutes. */
export const EDGE_RELEASE = 8;
export const SUN_START_LABEL: Partial<Record<DynamicHabitAnchor, string>> = {
  'sun-morning': `بداية ${SUN_WINDOW_NAME_AR['sun-morning']}`,
  'sun-noon': `بداية ${SUN_WINDOW_NAME_AR['sun-noon']}`,
  'sun-evening': `بداية ${SUN_WINDOW_NAME_AR['sun-evening']}`,
};
export const TINTS: Record<string, string> = {
  'after-wake': '#fbbf24',
  'before-sleep': '#8b5cf6',
  'after-fajr': '#818cf8',
  'sunrise-light': '#fb923c',
  duha: '#facc15',
  'after-dhuhr': '#34d399',
  'after-asr': '#38bdf8',
  'pre-maghrib': '#f472b6',
  'after-maghrib': '#c084fc',
  'after-isha': '#6366f1',
  'sun-morning': '#fde047',
  'sun-noon': '#fbbf24',
  'sun-evening': '#fb923c',
  'sun-morning-end': '#fde047',
  'sun-noon-end': '#fbbf24',
  'sun-evening-end': '#fb923c',
};
export const HOUR_LABELS: Array<{ h: number; t: string }> = [
  { h: 0, t: '12 ص' }, { h: 6, t: '6 ص' }, { h: 12, t: '12 م' }, { h: 18, t: '6 م' },
];

export type Magnet = { key: DynamicHabitAnchor; min: number };
export type HabitConflictInfo = {
  hasConflict: boolean;
  warnings: string[];
  suggestedTime24: string | null;
  suggestedTime12Ar: string | null;
  softNoteAr?: string | null;
  overlapAr?: string | null;
  beforeAdhan?: boolean;
};
/** `start`/`end` are the 5-min snap run; `from`/`to` are the exact minutes the period really starts and ends. */
export type Sector = { key: DynamicHabitAnchor; start: number; end: number; from: number; to: number; rep: number; primary: boolean };

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** The dial's period at a minute: the hour up to bedtime (capped at 24:00 to match the engine) is "before sleep". */
export const dialAnchorAt = (min: number, prayers: PrayerTimeItem[], plan: DailyRhythmPlan): DynamicHabitAnchor => {
  const bed = Math.min(absoluteBedtime(plan), 1440);
  if (min >= bed - 60 && min < bed) return 'before-sleep';
  const maghrib = prayers.find((p) => p.id === 'maghrib')?.adhanMinutes;
  const isha = prayers.find((p) => p.id === 'isha')?.adhanMinutes;
  if (maghrib !== undefined && isha !== undefined && isha < maghrib && min >= maghrib) return 'after-maghrib';
  return mapMinutesToHabitAnchor(min, prayers, plan);
};
export const to24 = (min: number) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
export const parseMin = (t: string): number | null => {
  const m = t.match(/^(\d{1,2}):(\d{2})$/);
  return m ? (Number(m[1]) * 60 + Number(m[2])) % 1440 : null;
};
/** The one minute -> angle mapping of the dial: 1440 min = 360 deg, 00:00 at the top, clockwise. */
export const minToDeg = (min: number) => min / 4;
export const pt = (r: number, deg: number) => {
  const a = (deg * Math.PI) / 180;
  return { x: C + r * Math.sin(a), y: C - r * Math.cos(a) };
};
export const pct = (v: number) => `${(v / V) * 100}%`;

/** Open clockwise arc of radius `r` from minute `m0` to minute `m1`. */
export const ringArc = (r: number, m0: number, m1: number) => {
  const a = pt(r, minToDeg(m0));
  const b = pt(r, minToDeg(m1));
  return `M${a.x} ${a.y}A${r} ${r} 0 ${m1 - m0 > 720 ? 1 : 0} 1 ${b.x} ${b.y}`;
};

export type DialEdge = { period: HabitMagnetPeriod; edge: HabitMagnet['edge']; min: number };
export const edgeKey = (e: Pick<HabitMagnet, 'period' | 'edge'>) => `${e.period}:${e.edge}`;

const clockDistance = (a: number, b: number) => {
  const d = Math.abs(a - b) % 1440;
  return Math.min(d, 1440 - d);
};

/**
 * A press on a wake or sleep link's handle: the link holds until the drag itself travels past EDGE_RELEASE.
 * Those edges never move, so an offset or stacked habit sits away from them even before any drag.
 */
export const holdsDialLink = (period: HabitMagnetPeriod | undefined, downMin: number, min: number) =>
  (period === 'wake' || period === 'sleep') && clockDistance(downMin, min) <= EDGE_RELEASE;

const isPrayerPeriod = (period: HabitMagnetPeriod) =>
  period !== 'wake' && period !== 'sleep' && !period.startsWith('sun-');

/**
 * The edge the dragged handle sticks to: the handle lands on the edge itself, on either side.
 * On an exact-minute tie (e.g. sun-evening end == maghrib guard), a prayer edge wins.
 * The held edge keeps it until it is dragged more than EDGE_RELEASE minutes away.
 */
export const nearestEdge = (handle: number, edges: ReadonlyArray<DialEdge>, heldKey: string | null): DialEdge | null => {
  const dist = (e: DialEdge) => clockDistance(handle, e.min);
  let found: DialEdge | null = null;
  for (const e of edges) {
    const d = dist(e);
    if (d > MAGNET) continue;
    const fd = found ? dist(found) : Infinity;
    if (!found || d < fd || (d === fd && isPrayerPeriod(e.period) && !isPrayerPeriod(found.period))) found = e;
  }
  const held = edges.find((e) => edgeKey(e) === heldKey);
  if (held && dist(held) <= EDGE_RELEASE) {
    // Hand off cleanly when the pointer reaches a distinct adjacent edge strictly closer than the held one.
    if (found && edgeKey(found) !== heldKey && dist(found) < dist(held)) return found;
    return held;
  }
  return found;
};

/**
 * Where the handle is drawn. A "before" habit pins it on its end (the magnet edge), any other on its start.
 * Visual only: the scheduled start is untouched. `unfixedAnchor` is null when a fixed time overrides the anchor.
 */
export const dialHandle = (
  start: number, span: number, magnetEdge: HabitMagnet['edge'] | undefined, unfixedAnchor: DynamicHabitAnchor | null,
): { min: number; side: HabitMagnet['edge'] } => {
  const side = magnetEdge ?? (unfixedAnchor === 'before-sleep' || unfixedAnchor === 'pre-maghrib' ? 'before' : 'after');
  return { side, min: side === 'before' ? (start + span) % 1440 : start };
};

/** Open arc on the handle track, from the handle: counter-clockwise for "before", clockwise for "after". */
export const durationArc = (handle: number, dur: number, side: HabitMagnet['edge'] = 'after') => {
  const cw = side === 'after';
  const a = pt(R_HANDLE, minToDeg(handle));
  const b = pt(R_HANDLE, minToDeg(cw ? handle + dur : handle - dur));
  return `M${a.x} ${a.y}A${R_HANDLE} ${R_HANDLE} 0 ${dur > 720 ? 1 : 0} ${cw ? 1 : 0} ${b.x} ${b.y}`;
};

/** Filled ring wedge between two minutes. */
export const minArcPath = (m0: number, m1: number) => arcPath(minToDeg(m0), minToDeg(m1));

export const arcPath = (d0: number, d1: number) => {
  const a = pt(R_OUT, d0);
  const b = pt(R_OUT, d1);
  const c = pt(R_IN, d1);
  const e = pt(R_IN, d0);
  const large = d1 - d0 > 180 ? 1 : 0;
  return `M${a.x} ${a.y}A${R_OUT} ${R_OUT} 0 ${large} 1 ${b.x} ${b.y}L${c.x} ${c.y}A${R_IN} ${R_IN} 0 ${large} 0 ${e.x} ${e.y}Z`;
};

export function polarFromRect(rect: DOMRect, cx: number, cy: number) {
  const px = ((cx - rect.left) / rect.width) * V - C;
  const py = ((cy - rect.top) / rect.height) * V - C;
  const deg = ((Math.atan2(px, -py) * 180) / Math.PI + 360) % 360;
  return { radius: Math.hypot(px, py), min: deg * 4 };
}

/** How far from the handle, in dial units, a press still means the handle and not the icon beside it. */
const HANDLE_GRAB = 12;
/**
 * On a phone the 44px icon buttons reach over the handle track. A press on the track, or on the handle itself,
 * belongs to the drag; only the rest of the button is a tap on that period.
 */
export function pressIsForHandle(press: { radius: number; min: number }, handleMin: number): boolean {
  const a = pt(press.radius, minToDeg(press.min));
  const b = pt(R_HANDLE, minToDeg(handleMin));
  return press.radius > R_OUT || Math.hypot(a.x - b.x, a.y - b.y) <= HANDLE_GRAB;
}
