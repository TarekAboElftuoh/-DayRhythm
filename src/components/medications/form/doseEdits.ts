import { medPrayerEdgeAnchor, resolveMedAnchorMinutes, resolveScheduledMedAnchorMinutes, type MedAnchorContext } from '../../../engines/rhythm/medAnchorEdge';
import { wrap1440 } from '../../../engines/rhythm/constants';
import type { MedAnchorRef, MedDoseAnchor } from '../../../types/dayrhythm';
import { findLockedAt, minToT24, t24ToMin, type MedLockedInterval } from '../../dashboard/medLockedAnchors';
import { draftDoseTime24, MAX_DOSES, type MedDraft } from './medDraft';
import { withoutAnchor } from './medDraftSession';

/** The schedule part of a draft. Doses are addressed by index, which survives a change of time. */
export type Doses = Pick<MedDraft, 'times24' | 'doseAnchors'>;
export interface DoseEnv { ctx: MedAnchorContext; locked: MedLockedInterval[] }

const STEP = 5;
const DAY_MIN = 1440;
const MAX_OFFSET = 120;
export const LINK_OFFSET = 15;

/** The minute a dose rings today, following its anchor. */
export function doseMinute(doses: Doses, index: number, ctx: MedAnchorContext): number {
  const key = doses.times24[index];
  return key === undefined ? 0 : t24ToMin(draftDoseTime24(key, doses.doseAnchors, ctx)) ?? 0;
}

/** True when a sleep or waking link would land in a prayer, so the dose rings at the edge of that prayer instead. */
export function isMovedOffPrayer(doses: Doses, index: number, ctx: MedAnchorContext): boolean {
  const anchor = doses.doseAnchors[doses.times24[index]];
  return !!anchor && resolveMedAnchorMinutes(anchor, ctx) !== resolveScheduledMedAnchorMinutes(anchor, ctx);
}

/** Minutes held by the other doses: where they ring and the keys they are stored under. */
function takenMinutes(doses: Doses, except: number, ctx: MedAnchorContext): Set<number> {
  return new Set(doses.times24.flatMap((key, i) => (i === except ? [] : [t24ToMin(key) ?? -1, doseMinute(doses, i, ctx)])));
}

export function nearestFree(min: number, locked: MedLockedInterval[], taken: ReadonlySet<number> = new Set()): number {
  for (let d = 0; d <= DAY_MIN / 2; d += STEP) {
    for (const candidate of [wrap1440(min - d), wrap1440(min + d)]) {
      if (!findLockedAt(candidate, locked) && !taken.has(candidate)) return candidate;
    }
  }
  return min;
}

/** Gives the dose a fixed time. Unchanged when another dose already has that minute. */
export function moveDose(doses: Doses, index: number, min: number, ctx: MedAnchorContext): Doses {
  const old = doses.times24[index];
  if (old === undefined || takenMinutes(doses, index, ctx).has(min)) return doses;
  return {
    times24: doses.times24.map((key, i) => (i === index ? minToT24(min) : key)),
    doseAnchors: withoutAnchor(doses.doseAnchors, old),
  };
}

/** Moves every dose by the same amount, so the gaps between them stay. Only for fixed times. */
export const shiftAll = (doses: Doses, delta: number): Doses => ({
  ...doses, times24: doses.times24.map((key) => minToT24(wrap1440((t24ToMin(key) ?? 0) + delta))),
});

export function minLinkOffset(ref: MedAnchorRef, edge: MedDoseAnchor['edge'], ctx: MedAnchorContext): number {
  if (ref === 'wake' || ref === 'sleep') return STEP;
  return medPrayerEdgeAnchor(ref, edge, ctx).offsetMin;
}

/** The first offset from `offset` up whose minute no other dose holds. */
function freeAnchor(anchor: MedDoseAnchor, ctx: MedAnchorContext, taken: ReadonlySet<number>): MedDoseAnchor | null {
  const from = Math.max(anchor.offsetMin, minLinkOffset(anchor.ref, anchor.edge, ctx));
  for (let offsetMin = from; offsetMin <= MAX_OFFSET; offsetMin += STEP) {
    const minute = resolveScheduledMedAnchorMinutes({ ...anchor, offsetMin }, ctx);
    if (minute === null) return null;
    if (!taken.has(minute)) return { ...anchor, offsetMin };
  }
  return null;
}

/** Ties an existing dose to a prayer, sleep or waking. Its key stays, so today's log still finds it. */
export function linkDose(doses: Doses, index: number, anchor: MedDoseAnchor, ctx: MedAnchorContext): Doses {
  const key = doses.times24[index];
  const free = key === undefined ? null : freeAnchor(anchor, ctx, takenMinutes(doses, index, ctx));
  return free ? { ...doses, doseAnchors: { ...doses.doseAnchors, [key]: free } } : doses;
}

export function addLinkedDose(doses: Doses, anchor: MedDoseAnchor, ctx: MedAnchorContext): Doses {
  if (doses.times24.length >= MAX_DOSES) return doses;
  const free = freeAnchor(anchor, ctx, takenMinutes(doses, -1, ctx));
  const minute = free && resolveScheduledMedAnchorMinutes(free, ctx);
  if (!free || minute === null) return doses;
  const key = minToT24(minute);
  return { times24: [...doses.times24, key], doseAnchors: { ...doses.doseAnchors, [key]: free } };
}

/** Back to a fixed time, at the nearest free minute to where it rings today. */
export function unlinkDose(doses: Doses, index: number, { ctx, locked }: DoseEnv): Doses {
  return moveDose(doses, index, nearestFree(doseMinute(doses, index, ctx), locked, takenMinutes(doses, index, ctx)), ctx);
}

/** ±5 or ±60 minutes. A fixed dose steps over prayers, sleep and other doses; a linked one changes its offset. */
export function nudgeDose(doses: Doses, index: number, delta: number, { ctx, locked }: DoseEnv): Doses {
  const key = doses.times24[index];
  if (key === undefined) return doses;
  const taken = takenMinutes(doses, index, ctx);
  const dir = Math.sign(delta) * STEP;
  const anchor = doses.doseAnchors[key];
  if (anchor) {
    const sign = anchor.edge === 'before' ? -1 : 1;
    const low = minLinkOffset(anchor.ref, anchor.edge, ctx);
    // Near a prayer several offsets ring at the same minute: step until the ring itself moves.
    const current = doseMinute(doses, index, ctx);
    const clamp = (n: number) => Math.max(low, Math.min(MAX_OFFSET, n));
    for (let offsetMin = clamp(anchor.offsetMin + sign * delta); ; offsetMin += sign * dir) {
      if (offsetMin < low || offsetMin > MAX_OFFSET) return doses;
      const minute = resolveScheduledMedAnchorMinutes({ ...anchor, offsetMin }, ctx);
      if (minute !== null && minute !== current && !taken.has(minute)) return { ...doses, doseAnchors: { ...doses.doseAnchors, [key]: { ...anchor, offsetMin } } };
    }
  }
  const start = doseMinute(doses, index, ctx) + delta;
  for (let moved = 0; moved < DAY_MIN; moved += STEP) {
    const min = wrap1440(start + Math.sign(delta) * moved);
    if (!findLockedAt(min, locked) && !taken.has(min)) return moveDose(doses, index, min, ctx);
  }
  return doses;
}

export function removeDoseAt(doses: Doses, index: number): Doses {
  const key = doses.times24[index];
  return key === undefined ? doses : {
    times24: doses.times24.filter((_, i) => i !== index), doseAnchors: withoutAnchor(doses.doseAnchors, key),
  };
}

/** A new fixed dose, four hours after the last one where the day allows it. */
export function addFixedDose(doses: Doses, { ctx, locked }: DoseEnv): Doses {
  if (doses.times24.length >= MAX_DOSES) return doses;
  const minutes = doses.times24.map((_, i) => doseMinute(doses, i, ctx));
  const wanted = minutes.length ? Math.min(Math.max(...minutes) + 240, DAY_MIN - STEP) : 480;
  const min = nearestFree(wanted, locked, takenMinutes(doses, -1, ctx));
  return { ...doses, times24: [...doses.times24, minToT24(min)] };
}
