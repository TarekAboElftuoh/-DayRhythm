import type { DynamicHabitAnchor, HabitActionProposal, HabitMagnet } from '../../types/rhythm/habits';
import { clampMagnetGap } from './habitLimits';

const periods = new Map<DynamicHabitAnchor, HabitMagnet['period']>([
  ['after-fajr', 'fajr'], ['after-dhuhr', 'dhuhr'], ['after-asr', 'asr'],
  ['pre-maghrib', 'maghrib'], ['after-maghrib', 'maghrib'], ['after-isha', 'isha'],
]);

/** Convert the proposal to the same link used by the timeline, alarms and sync. */
export function prayerOffsetMagnet(anchor?: DynamicHabitAnchor, minutes?: number): HabitMagnet | undefined {
  const period = anchor && periods.get(anchor);
  if (!period || typeof minutes !== 'number' || !Number.isFinite(minutes)) return;
  const before = anchor === 'pre-maghrib';
  const offsetMin = clampMagnetGap(Math.round(Math.abs(minutes) / 5) * 5);
  return before ? { period, edge: 'before', offsetMin, fromAdhan: true } : { period, edge: 'after', offsetMin };
}

export function normalizeHabitOffset(action: HabitActionProposal): HabitActionProposal | null {
  if (action.anchorOffsetMin === undefined) return action;
  const { anchorOffsetMin, ...rest } = action;
  const magnet = prayerOffsetMagnet(action.anchor, anchorOffsetMin);
  if (!magnet || action.fixedTime24 !== undefined || action.magnet !== undefined) return null;
  return { ...rest, magnet };
}

/** Before-adhan requests include the existing protected lead in the requested gap. */
export function magnetGap(magnet: HabitMagnet, edgeMin: number, adhanMin?: number): number {
  const lead = magnet.fromAdhan && magnet.edge === 'before' && adhanMin !== undefined
    ? Math.max(0, adhanMin - edgeMin) : 0;
  return Math.max(0, (magnet.offsetMin ?? 0) - lead);
}
