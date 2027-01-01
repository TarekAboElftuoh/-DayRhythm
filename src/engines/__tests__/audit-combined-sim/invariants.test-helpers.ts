/** Rules every built day must keep. Each returns readable problems, so a failing seed explains itself. */
import { buildLockedIntervalsAndBlocks, findLockedCollision, withoutPrayerGuard } from '../../rhythm/timelineIntervals';
import { isSystemBlockId, type DayTimelinePlacedItem, type DayTimelineUnplacedItem } from '../../rhythm/timelineTypes';
import type { BuiltDay, World } from './world.test-helpers';

export type Span = { id: string; start: number; end: number };
export const overlaps = (a: Span, b: Span) => a.start < b.end && b.start < a.end;

/** Minutes an item holds on the grid: a point task still takes 5. */
export const spanOf = (p: Pick<DayTimelinePlacedItem, 'id' | 'startMin' | 'durationMin'>): Span =>
  ({ id: p.id, start: p.startMin, end: p.startMin + Math.max(5, p.durationMin) });

/** Holds real time. A reminder is a point, and a habit already ticked may be drawn at a nominal spot of a full period. */
export const holdsTime = (p: DayTimelinePlacedItem): boolean => !p.habit?.reminderOnly && !(p.kind === 'habit' && p.completed);

export function badNumbers(value: unknown, path = 'model'): string[] {
  if (typeof value === 'number') return Number.isFinite(value) ? [] : [`${path} is ${value}`];
  if (Array.isArray(value)) return value.flatMap((v, i) => badNumbers(v, `${path}[${i}]`));
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([k, v]) => badNumbers(v, `${path}.${k}`));
  return [];
}

/** Every open item is on the grid or in the tray, once. */
/** Shared by the generated worlds and the lived days. */
export type DayParts = Pick<BuiltDay, 'model' | 'timed' | 'blocks' | 'prayers' | 'plan' | 'weekday'>;

export function conservationProblems(w: World, day: DayParts): string[] {
  const all = [...day.model.placedBlocks, ...day.model.unplacedBlocks];
  const count = (test: (p: DayTimelinePlacedItem | DayTimelineUnplacedItem) => boolean) => all.filter(test).length;
  const out: string[] = [];
  for (const t of w.tasks) {
    const n = count((p) => p.dayTaskId === t.id);
    const wanted = t.completed && !day.timed.some((x) => x.id === t.id) ? 0 : 1;
    if (n !== wanted) out.push(`task ${t.id} shown ${n}x, wanted ${wanted}`);
  }
  for (const b of day.blocks.filter((x) => !isSystemBlockId(x.id))) {
    const n = count((p) => p.scheduleBlock?.id === b.id);
    if (!b.isAllDay && n !== 1) out.push(`event ${b.id} shown ${n}x`);
  }
  for (const h of w.habits) if (count((p) => p.habit?.id === h.id) > 1) out.push(`habit ${h.id} shown twice`);
  const ids = all.map((p) => p.id);
  if (new Set(ids).size !== ids.length) out.push('duplicate ids');
  return out;
}

export const wallsOf = (w: World, day: DayParts) =>
  buildLockedIntervalsAndBlocks(day.prayers, day.plan, w.profile, day.weekday).collisionIntervals;

/**
 * Open items never sit on a prayer, sleep, Suhoor or nap. An event may, only while it is running into the guard
 * before a prayer; a reminder is a point and may touch the first minute of a wall.
 */
export function wallProblems(w: World, day: DayParts): string[] {
  const walls = wallsOf(w, day);
  return day.model.placedBlocks
    .filter((p) => !p.completed && p.kind !== 'event' && !p.habit?.magnet && !p.habit?.suhoorPolicy)
    .flatMap((p) => {
      const hit = findLockedCollision(p.startMin, p.startMin + Math.max(1, p.durationMin), walls);
      const touches = p.habit?.reminderOnly && hit?.startMin === p.startMin;
      return hit && !touches ? [`${p.id} ${p.startMin}+${p.durationMin} hits ${hit.kind} ${hit.startMin}-${hit.endMin}`] : [];
    });
}

/** Suggested slots are usable together: free, apart, in the future, inside the day and on the 5-minute grid. */
export function suggestionProblems(w: World, day: DayParts, nowMin = w.nowMin): string[] {
  const walls = wallsOf(w, day);
  const taken = day.model.placedBlocks.filter(holdsTime).map(spanOf);
  const out: string[] = [];
  const slots: Span[] = [];
  for (const u of day.model.unplacedBlocks) {
    const s = u.suggestedSlot;
    if (!s) continue;
    // A reminder needs one free minute, everything else at least five.
    const span = { id: u.id, start: s.startMin, end: s.startMin + (u.habit?.reminderOnly ? 1 : Math.max(5, u.durationMin)) };
    if (span.start < nowMin) out.push(`${u.id} suggested ${span.start} before now ${nowMin}`);
    if (span.start < 0 || span.start > 1435 || span.end > 1440) out.push(`${u.id} outside the day ${span.start}-${span.end}`);
    if (span.start % 5) out.push(`${u.id} off the 5-minute grid at ${span.start}`);
    const hit = findLockedCollision(span.start, span.end, walls);
    if (hit) out.push(`${u.id} ${span.start}-${span.end} suggested on ${hit.kind}`);
    for (const t of taken) if (overlaps(span, t)) out.push(`${u.id} ${span.start}-${span.end} suggested on ${t.id} ${t.start}-${t.end}`);
    for (const o of u.habit?.reminderOnly ? [] : slots) if (overlaps(span, o)) out.push(`${u.id} suggested on suggestion ${o.id}`);
    if (!u.habit?.reminderOnly) slots.push(span);
  }
  return out;
}

/** An event may enter the minutes before an adhan, never the prayer: only one already running from there stays. */
export function eventProblems(w: World, day: DayParts, nowMin = w.nowMin): string[] {
  const walls = wallsOf(w, day);
  return day.model.placedBlocks.filter((p) => p.kind === 'event' && !p.completed).flatMap((p) => {
    const realMin = p.scheduleBlock?.durationMin ?? p.durationMin;
    const guarded = findLockedCollision(p.startMin, p.startMin + p.durationMin, walls)?.hitsPrePrayerGuard;
    const running = p.startMin <= nowMin && nowMin < p.endMin;
    const hit = findLockedCollision(p.startMin, p.startMin + Math.max(1, realMin), withoutPrayerGuard(walls));
    return hit && !(guarded && running) ? [`${p.id} ${p.startMin}+${p.durationMin} on ${hit.kind}`] : [];
  });
}

export function freeWindowProblems(w: World, day: DayParts): string[] {
  const walls = wallsOf(w, day);
  return day.model.freeWindows.flatMap((f, i, all) => {
    const out: string[] = [];
    const hit = findLockedCollision(f.startMin, f.endMin, walls);
    if (hit) out.push(`free ${f.startMin}-${f.endMin} covers ${hit.kind} ${hit.startMin}-${hit.endMin}`);
    if (f.durationMin !== f.endMin - f.startMin || f.durationMin <= 0) out.push(`free window ${i} has a wrong length`);
    if (i && f.startMin < all[i - 1].endMin) out.push(`free windows ${i - 1} and ${i} overlap`);
    return out;
  });
}
