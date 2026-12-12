import type { DayTask } from '../../types/rhythm/dayTask';
import type { DayTimelinePlacedItem } from '../../engines/rhythm/timelineTypes';
import { isBackgroundPlacedItem } from '../../engines/rhythm/occupiedSchedule';

/** Planned hours vs the daily ceiling: events and tasks only (no prayers, sleep or habits). */

export const DEFAULT_CAPACITY_HOURS = 8;

/** Unset → default; `null` or 0 → no ceiling. */
export function capacityCeilingHours(stored: number | null | undefined): number | null {
  if (stored === undefined) return DEFAULT_CAPACITY_HOURS;
  return stored === null || stored <= 0 ? null : stored;
}

/** Overlapping items count once; a task already on the grid is not added again. */
export function plannedMinutes(
  placed: readonly DayTimelinePlacedItem[], tasks: readonly DayTask[], todayIso: string,
): number {
  const counted = placed.filter((p) => p.kind !== 'habit' && !p.systemTask && !isBackgroundPlacedItem(p));
  const spans = counted.map((p) => [p.startMin, p.startMin + p.durationMin]).sort((a, b) => a[0] - b[0]);
  let total = 0;
  let end = -Infinity;
  for (const [s, e] of spans) {
    total += Math.max(0, e - Math.max(s, end));
    end = Math.max(end, e);
  }
  const onGrid = new Set(placed.map((p) => p.dayTaskId));
  for (const t of tasks) {
    if (t.deleted || t.scheduledDate !== todayIso || t.gridVisibility || onGrid.has(t.id)) continue;
    total += t.durationMin ?? 0;
  }
  return total;
}

export function hoursLabel(totalMin: number): string {
  const safe = Math.max(0, Math.round(totalMin));
  const h = Math.floor(safe / 60);
  const m = safe % 60;
  if (m === 0) return `${h} س`;
  return h === 0 ? `${m} د` : `${h} س ${m} د`;
}
