import type { TaskPriority } from '../dashboard/useDayTasks';

export const PRIORITY_ORDER_UP: TaskPriority[] = ['low', 'medium', 'high'];
export const PRIORITY_NEXT: Record<TaskPriority, TaskPriority> = { high: 'medium', medium: 'low', low: 'high' };
export const PRIORITY_LABEL: Record<TaskPriority, string> = { high: 'عالية', medium: 'متوسطة', low: 'عادية' };
export const PRIORITY_HEX: Record<TaskPriority, string> = { high: '#f43f5e', medium: '#fbbf24', low: '#71717a' };

export const PRIORITY_PX = 18;
const EDGE_GUARD_PX = 28;
/** Leave Android's back gesture free, including on the priority and grid handles. */
export function canStartTaskGesture(
  event: Pick<PointerEvent, 'isPrimary' | 'button' | 'clientX'>, width: number,
): boolean {
  return event.isPrimary && event.button === 0
    && event.clientX >= EDGE_GUARD_PX && event.clientX <= width - EDGE_GUARD_PX;
}

/** Vertical drag: up raises priority, down lowers it. */
export function scrubPriority(start: TaskPriority, dy: number): TaskPriority {
  const steps = Math.round(-dy / PRIORITY_PX);
  const i = Math.max(0, Math.min(2, PRIORITY_ORDER_UP.indexOf(start) + steps));
  return PRIORITY_ORDER_UP[i];
}

export const QUICK_DATES: Array<{ label: string; days: number | null }> = [
  { label: 'بلا موعد', days: null },
  { label: 'اليوم', days: 0 },
  { label: 'غدًا', days: 1 },
  { label: 'بعد غد', days: 2 },
  { label: 'الأسبوع المقبل', days: 7 },
];
/** Active quick pill; a date outside the quick set has none (-1) and gets its own MM-DD chip. */
export function dateTrackIndex(dates: readonly string[], value: string): { index: number; customLabel: string | null } {
  const index = dates.indexOf(value);
  return { index, customLabel: index < 0 && value ? value.slice(5) : null };
}
export const DATE_PX = 36;
/** Horizontal drag across the quick dates. RTL: dragging toward the left moves to a later date. */
export function scrubIndex(startIdx: number, dx: number, len: number, pxPerStep = DATE_PX): number {
  return Math.max(0, Math.min(len - 1, startIdx - Math.round(dx / pxPerStep)));
}

/** Time already taken today on the task bar (tasks and events; prayers and sleep come as anchors). */
export interface BusySpan { id: string; startMin: number; endMin: number }

export function busySpans(
  items: ReadonlyArray<{ id: string; kind: string; startMin: number; endMin: number; completed: boolean; dayTaskId?: string }>
): BusySpan[] {
  return items
    .filter((i) => i.kind === 'event' || (i.kind === 'task' && !i.completed))
    .map((i) => ({ id: i.dayTaskId ?? i.id, startMin: i.startMin, endMin: Math.max(i.endMin, i.startMin + TIME_STEP) }));
}

export const TIME_STEP = 5;
export const MAX_TIME_MIN = 24 * 60 - TIME_STEP;
export const TIME_PX = 7;
const pad2 = (n: number) => String(n).padStart(2, '0');
export const minutesToTime = (m: number): string => `${pad2(Math.floor(m / 60))}:${pad2(m % 60)}`;
export const timeToMinutes = (t: string): number => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t);
  return m ? Math.min(MAX_TIME_MIN, Number(m[1]) * 60 + Number(m[2])) : 0;
};
export const snapTime = (min: number): number =>
  Math.max(0, Math.min(MAX_TIME_MIN, Math.round(min / TIME_STEP) * TIME_STEP));
/** Horizontal relative slide on the time track (LTR ruler: right = later), 5-min snaps, ~7px/step. */
export function scrubTime(startMin: number, dx: number, pxPerStep = TIME_PX): number {
  return snapTime(startMin + Math.round(dx / pxPerStep) * TIME_STEP);
}

export const SWIPE_DONE = 70;
export const SWIPE_SNOOZE = 65;
export const SWIPE_DELETE = 135;
export type SwipeStage = 'none' | 'done' | 'snooze' | 'delete';

/** In RTL, a rightward drag exposes inline-end and a leftward drag exposes inline-start. */
export const rtlSwipeRevealSide = (stage: SwipeStage): 'start' | 'end' =>
  stage === 'done' ? 'end' : 'start';
/** Physical x offset → action stage (not affected by RTL). */
export function swipeStage(x: number): SwipeStage {
  if (x > SWIPE_DONE) return 'done';
  if (x < -SWIPE_DELETE) return 'delete';
  if (x <= -SWIPE_SNOOZE) return 'snooze';
  return 'none';
}
