import type { ScheduleBlock } from '../../types/dayrhythm';
import type { ComputedSunlightSession } from '../sunlightEngine';
import type { DayTimelineLockedBlock } from '../rhythm/timelineTypes';

/** The evening ("red sun") session starts this long before Maghrib. */
export const EVENING_SUN_LEAD_MIN = 30;
export const eveningSunStartMin = (maghribMin: number): number => maghribMin - EVENING_SUN_LEAD_MIN;

export interface SunDayGate {
  /** Master sunlight switch. */
  enabled: boolean;
  deferredByTravel: boolean;
  /** Quiet Day ("يوم هادئ"). */
  quietDay: boolean;
}

/** The one rule for which sessions a day really has: timeline cards and alarms both use it. */
export function visibleSunSessions<T extends Pick<ComputedSunlightSession, 'enabled' | 'isCloudBlocked'>>(
  sessions: readonly T[],
  gate: SunDayGate
): T[] {
  if (!gate.enabled || gate.deferredByTravel || gate.quietDay) return [];
  return sessions.filter((s) => s.enabled && !s.isCloudBlocked);
}

export function buildSunlightTimelineBlocks(
  sessions: readonly ComputedSunlightSession[],
  gate: SunDayGate,
  dateIso: string
): ScheduleBlock[] {
  return visibleSunSessions(sessions, gate).map((s) => ({
    id: `sunlight_${s.id}`,
    emojiPair: s.emoji,
    categoryAr: s.labelAr,
    categoryEn: s.id,
    startMin: s.startMinutes,
    durationMin: s.durationMinutes,
    minDurationMin: s.durationMinutes,
    isAnchor: true,
    travelGroup: 'ANCHOR' as const,
    canShiftEvening: false,
    completed: false,
    deleted: false,
    dateIso,
    description: s.descAr,
    source: 'offline' as const,
  }));
}

/** Locked timeline cards for the sun blocks: real session length, one card per id. */
export function sunlightLockedBlocks(blocks: readonly ScheduleBlock[]): DayTimelineLockedBlock[] {
  const byId = new Map<string, DayTimelineLockedBlock>();
  for (const blk of blocks) {
    if (blk.deleted || !blk.id.startsWith('sunlight_')) continue;
    const dur = Math.max(1, Math.round(blk.durationMin));
    byId.set(blk.id, {
      id: blk.id,
      kind: 'system',
      titleAr: blk.categoryAr,
      emoji: blk.emojiPair || '☀️',
      startMin: blk.startMin,
      endMin: blk.startMin + dur,
      durationMin: dur,
      isLocked: true,
      subtitleAr: blk.description,
    });
  }
  return [...byId.values()];
}
