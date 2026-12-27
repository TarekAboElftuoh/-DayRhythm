import type { DynamicHabit, FreeWindow } from '../../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../../../engines/rhythm/constants';
import { habitHardIntervals, type MagnetDayContext } from '../../../engines/rhythm/anchorMatrix';
import { pickInAnchorWindow, type AnchorWindow } from '../../../engines/rhythm/anchorSpace';
import { habitClashReasonAr } from '../../../engines/rhythm/habitOverlap';
import { DRAFT_HABIT_ID, hardFor, resolvePinnedSlots } from '../../../engines/rhythm/habitPriority';
import { overnightWalls } from '../../../engines/rhythm/sleepHabitWindow';
import { findLockedCollision } from '../../../engines/rhythm/timelineIntervals';
import type { LockedInterval } from '../../../engines/rhythm/timelineTypes';

export type DialWallBandKind = Exclude<LockedInterval['kind'], 'prayer'> | 'postFajrRest';
export interface DialWallBand { kind: DialWallBandKind; from: number; to: number }
export interface OtherHabitSlot { startMin: number; endMin: number; title?: string }

/** Unblocked pinned slots of other habits, resolved in one placer pass (excluding the edited/draft habit). */
export function resolveOtherHabitSlots(
  habits: ReadonlyArray<DynamicHabit>,
  editingHabitId: string | null | undefined,
  ctx: MagnetDayContext,
  draft?: DynamicHabit
): OtherHabitSlot[] {
  const selfId = editingHabitId ?? DRAFT_HABIT_ID;
  const list = draft
    ? (habits.some((h) => h.id === selfId) ? habits.map((h) => (h.id === selfId ? draft : h)) : [...habits, draft])
    : habits.filter((h) => h.id !== selfId);
  const slots = resolvePinnedSlots({ ...ctx, habits: list });
  const titles = new Map(habits.map((h) => [h.id, h.title]));
  const out: OtherHabitSlot[] = [];
  for (const [id, slot] of slots) {
    if (id === selfId || id === DRAFT_HABIT_ID || slot.blocked || slot.endMin <= slot.startMin) continue;
    out.push({ startMin: slot.startMin, endMin: slot.endMin, title: titles.get(id) ?? '' });
  }
  return out;
}

/** Exact walls the placer enforces for the current draft: hard intervals + other habits' pinned slots. */
export function dialWalls(
  ctx: MagnetDayContext,
  draft: { suhoorPolicy?: DynamicHabit['suhoorPolicy']; reminderOnly?: boolean; sleepLink: boolean },
  otherSlots: ReadonlyArray<OtherHabitSlot>
): LockedInterval[] {
  const profile = ctx.profile ?? DEFAULT_LIFE_PROFILE;
  const weekday = ctx.weekday ?? undefined;
  const hard = habitHardIntervals(ctx.prayers, ctx.plan, profile, weekday);
  const base = draft.sleepLink ? overnightWalls(ctx.plan, ctx.prayers, profile, weekday, hard) : hard;
  const walls = hardFor(draft, base);
  if (draft.reminderOnly) return walls;
  const habitWalls: LockedInterval[] = otherSlots
    .filter((s) => s.endMin > s.startMin)
    .map((s) => ({ kind: 'habit', startMin: s.startMin, endMin: s.endMin, reasonAr: habitClashReasonAr(s.title ?? '', false) }));
  return [...walls, ...habitWalls];
}

/** Non-prayer visual bands clipped to [0, 1440], with touching same-kind spans merged and never >= 1440. */
export function wallBands(walls: ReadonlyArray<LockedInterval>): DialWallBand[] {
  const byKind = new Map<DialWallBandKind, Array<{ from: number; to: number }>>();
  for (const w of walls) {
    if (w.kind === 'prayer' || w.endMin <= w.startMin) continue;
    const from = Math.max(0, w.startMin);
    const to = Math.min(1440, w.endMin);
    if (to <= from || to - from >= 1440) continue;
    const kind: DialWallBandKind = w.postFajrRest ? 'postFajrRest' : w.kind;
    const arr = byKind.get(kind);
    if (arr) arr.push({ from, to });
    else byKind.set(kind, [{ from, to }]);
  }
  const out: DialWallBand[] = [];
  for (const [kind, spans] of byKind) {
    spans.sort((a, b) => a.from - b.from || a.to - b.to);
    for (const span of spans) {
      const last = out[out.length - 1];
      if (last && last.kind === kind && span.from <= last.to) {
        const mergedTo = Math.max(last.to, span.to);
        if (mergedTo - last.from < 1440) last.to = mergedTo;
      } else {
        out.push({ kind, from: span.from, to: span.to });
      }
    }
  }
  return out;
}

/** Nearest 5-minute start in [0, 1440 - dur] clear of every non-Suhoor wall (D3). */
export function nearestFreeStart(walls: ReadonlyArray<LockedInterval>, start: number, dur: number): number | null {
  const active = walls.filter((w) => w.kind !== 'suhoor' && w.endMin > w.startMin);
  const maxStart = 1440 - dur;
  if (maxStart < 0) return null;
  const base = Math.max(0, Math.min(maxStart, Math.round(start / 5) * 5));
  for (let delta = 0; delta <= 1440; delta += 5) {
    for (const cand of delta === 0 ? [base] : [base + delta, base - delta]) {
      if (cand < 0 || cand > maxStart) continue;
      if (!findLockedCollision(cand, cand + dur, active)) return cand;
    }
  }
  return null;
}

/** Whether the anchor window still has contiguous room of `dur` minutes outside `walls`. */
export function anchorRoom(walls: ReadonlyArray<LockedInterval>, pref: AnchorWindow, dur: number): boolean {
  const blocked = walls
    .map((w) => ({ startMin: Math.max(0, w.startMin), endMin: Math.min(1440, w.endMin) }))
    .filter((w) => w.endMin > w.startMin)
    .sort((a, b) => a.startMin - b.startMin || a.endMin - b.endMin);
  const windows: FreeWindow[] = [];
  let cursor = 0;
  for (const w of blocked) {
    if (w.startMin > cursor) windows.push({ startMin: cursor, endMin: w.startMin, durationMin: w.startMin - cursor, label: '' });
    cursor = Math.max(cursor, w.endMin);
  }
  if (cursor < 1440) windows.push({ startMin: cursor, endMin: 1440, durationMin: 1440 - cursor, label: '' });
  return pickInAnchorWindow(windows, pref, dur) !== null;
}
