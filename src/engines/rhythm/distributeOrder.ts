/** Who is offered a free slot first, and who «توزيع الكل» leaves alone (owner's choices). */
import type { TaskPriority } from '../../types/rhythm/dayTask';
import type { DayTimelineUnplacedItem } from './timelineTypes';

export interface TaskUrgency { priority?: TaskPriority; dueDate?: string; dueTime?: string }

const RANK: Record<TaskPriority, number> = { high: 0, medium: 1, low: 2 };

/** Only the set fields, so a task without them stays as it was. */
export const urgencyOf = (t: TaskUrgency): TaskUrgency => ({
  ...(t.priority && { priority: t.priority }), ...(t.dueDate && { dueDate: t.dueDate }), ...(t.dueTime && { dueTime: t.dueTime }),
});

/** A Google meeting involves other people: placed by hand only, as in the day shift. */
export const isGoogleMeeting = (item: Pick<DayTimelineUnplacedItem, 'googleEventId' | 'scheduleBlock'>): boolean =>
  Boolean(item.googleEventId || item.scheduleBlock?.googleEventId);

const rank = (u: DayTimelineUnplacedItem) => (isGoogleMeeting(u) ? 3 : RANK[u.priority ?? 'medium']);
/** A date without a time is due by the end of that day; no date comes last. */
const deadline = (u: DayTimelineUnplacedItem) => (u.dueDate ? `${u.dueDate}T${u.dueTime ?? '24:00'}` : '~');

/** High priority, then the nearest deadline, then list order. Returns a copy: the tray keeps its own order. */
export const inDistributeOrder = (items: readonly DayTimelineUnplacedItem[]): DayTimelineUnplacedItem[] =>
  [...items].sort((a, b) => {
    const byRank = rank(a) - rank(b);
    if (byRank) return byRank;
    const [da, db] = [deadline(a), deadline(b)];
    return da < db ? -1 : da > db ? 1 : 0;
  });
