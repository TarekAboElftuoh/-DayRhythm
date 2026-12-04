import type { DailyRhythmPlan, LifeProfile, PrayerTimeItem, ScheduleBlock } from '../../types/dayrhythm';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { prayerPreBuffer } from '../../engines/prayer/prayerGuard';
import { resolvePrayerWindows } from '../../engines/prayer/prayerWindows';

/** A time range (minutes from midnight) that medications must not land in. */
export interface MedLockedInterval {
  startMin: number; // inclusive
  endMin: number; // exclusive
  labelAr: string;
}

const DAY_MIN = 1440;
const STEP = 5; // scrubber step, minutes

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Obligatory prayers (lead + silence buffer), night sleep and any block flagged
 * `isHardBlock`, as locked intervals. Regular events (study, travel...) never lock.
 */
export function buildMedLockedIntervals(
  prayers: PrayerTimeItem[],
  plan: DailyRhythmPlan,
  profile: LifeProfile,
  blocks: ScheduleBlock[] = []
): MedLockedInterval[] {
  const out: MedLockedInterval[] = [];
  for (const { prayer: p, durationMin } of resolvePrayerWindows(prayers, profile, plan.weekday)) {
    const endMin = p.adhanMinutes + durationMin;
    const start = Math.max(0, p.adhanMinutes - prayerPreBuffer(profile));
    const end = Math.min(DAY_MIN, endMin);
    if (end > start) {
      out.push({
        startMin: start,
        endMin: end,
        labelAr: `صلاة ${p.nameAr} (${formatMinutes12h(start)} – ${formatMinutes12h(end)})`,
      });
    }
  }
  const bed = plan.bedtimeMin;
  const wake = plan.wakeMin;
  const sleepLabel = `النوم (${formatMinutes12h(bed)} – ${formatMinutes12h(wake)})`;
  if (bed > wake) {
    out.push({ startMin: bed, endMin: DAY_MIN, labelAr: sleepLabel });
    if (wake > 0) out.push({ startMin: 0, endMin: wake, labelAr: sleepLabel });
  } else if (bed < wake) {
    out.push({ startMin: bed, endMin: wake, labelAr: sleepLabel });
  }
  for (const b of blocks) {
    if (!b.isHardBlock || b.deleted || b.isAllDay || b.durationMin <= 0) continue;
    const start = Math.max(0, Math.min(DAY_MIN - 1, b.startMin));
    const end = start + Math.min(DAY_MIN, b.durationMin);
    const labelAr = (b.categoryAr || 'حدث مهم').trim().slice(0, 42);
    out.push({ startMin: start, endMin: Math.min(DAY_MIN, end), labelAr });
    if (end > DAY_MIN) out.push({ startMin: 0, endMin: end - DAY_MIN, labelAr });
  }
  return out;
}

export const t24ToMin = (t24: string): number | null => {
  const m = t24.match(/^(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
};

export const minToT24 = (min: number): string => `${pad(Math.floor(min / 60))}:${pad(min % 60)}`;

export function findLockedAt(min: number, locked: MedLockedInterval[]): MedLockedInterval | null {
  return locked.find((l) => min >= l.startMin && min < l.endMin) ?? null;
}

/** Free scrubber-aligned minutes just outside an interval (valid only if inside the day and not locked). */
function validEdges(hit: MedLockedInterval, locked: MedLockedInterval[]): number[] {
  const before = Math.floor((hit.startMin - 1) / STEP) * STEP;
  const after = Math.ceil(hit.endMin / STEP) * STEP;
  return [before, after].filter((e) => e >= 0 && e < DAY_MIN && !findLockedAt(e, locked));
}

/**
 * While dragging: a locked value stops at the free edge the drag came from
 * (a magnetic wall), so sleep blocks are never jumped across.
 */
export function resolveDragTarget(prev: number, next: number, locked: MedLockedInterval[]): number {
  const hit = findLockedAt(next, locked);
  if (!hit) return next;
  const edges = validEdges(hit, locked);
  if (edges.length === 0) return prev;
  const preferred = prev < hit.startMin ? Math.floor((hit.startMin - 1) / STEP) * STEP : Math.ceil(hit.endMin / STEP) * STEP;
  return edges.includes(preferred) ? preferred : edges[0];
}

/** On release / pill tap: a locked value snaps to the nearest free edge. */
export function resolveRelease(min: number, locked: MedLockedInterval[]): number {
  const hit = findLockedAt(min, locked);
  if (!hit) return min;
  const edges = validEdges(hit, locked);
  if (edges.length === 0) return min;
  return edges.reduce((best, e) => (Math.abs(e - min) < Math.abs(best - min) ? e : best));
}
