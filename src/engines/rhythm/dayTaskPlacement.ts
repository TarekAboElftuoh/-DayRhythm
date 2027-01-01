/** DayTasks as first-class timeline items: timed ones claim free time before habits; untimed ones go to the tray. Pure. */
import type { DailyRhythmPlan, FreeWindow, PrayerTimeItem } from '../../types/dayrhythm';
import type { TimedDayTask, UntimedDayTask } from './dayTaskTimeline';
import { urgencyOf } from './distributeOrder';
import { clashesWithEvent } from './eventClash';
import { claimFreeInterval } from './timelineHelpers';
import { findLockedCollision } from './timelineIntervals';
import {
  classifyScientificTaskEnergy,
  type DayTimelinePlacedItem, type DayTimelineUnplacedItem, type LockedInterval,
} from './timelineTypes';

/** A point-in-time task (0 min) still reserves this much of the grid. */
export const POINT_TASK_SPAN_MIN = 5;
const DEFAULT_EMOJI = '☑️';
export const UNTIMED_REASON_AR = 'مهمة بدون وقت';
export const ROLLED_OVER_REASON_AR = 'مُرحّلة — اختر وقتاً';

export interface PlaceDayTasksInput {
  timed: TimedDayTask[];
  untimed: UntimedDayTask[];
  collisionIntervals: LockedInterval[];
  /** Free windows still open; claimed in place. */
  remaining: FreeWindow[];
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  placedBlocks: DayTimelinePlacedItem[];
  unplacedBlocks: DayTimelineUnplacedItem[];
  deepWorkRanges: Array<[number, number]>;
}

/** Removes `[startMin, startMin + spanMin)` from every free window it overlaps. */
function claimSpan(input: PlaceDayTasksInput, startMin: number, spanMin: number): void {
  const { remaining, prayers, plan } = input;
  const endMin = startMin + spanMin;
  // Reverse: a claim splices one window into 0–2, so lower indexes stay valid.
  for (let w = remaining.length - 1; w >= 0; w--) {
    const ovS = Math.max(remaining[w].startMin, startMin);
    const ovE = Math.min(remaining[w].endMin, endMin);
    if (ovE > ovS) claimFreeInterval(remaining, w, ovS, ovE - ovS, prayers, plan);
  }
}

function placeTimed(input: PlaceDayTasksInput, dt: TimedDayTask): void {
  const dur = dt.durationMin ?? 0;
  const spanMin = dur || POINT_TASK_SPAN_MIN;
  const collision = findLockedCollision(dt.startMin, dt.startMin + Math.max(dur, 1), input.collisionIntervals);
  // Completed tasks stay where they were done; open ones never sit on a prayer, sleep, Suhoor or nap.
  if (collision && !dt.completed) {
    input.unplacedBlocks.push({
      id: `unplaced_daytask_${dt.id}`,
      kind: 'task',
      sourceId: dt.id,
      title: dt.title,
      emoji: dt.emoji ?? DEFAULT_EMOJI,
      durationMin: dur,
      requestedStartMin: dt.startMin,
      conflictKind: collision.kind,
      conflictReasonAr: collision.reasonAr,
      suggestedSlot: null,
      dayTaskId: dt.id,
      ...urgencyOf(dt),
    });
    return;
  }
  claimSpan(input, dt.startMin, spanMin);
  const clashes = !dt.allowOverlap && (input.placedBlocks.some((p) =>
    p.kind === 'task' && p.startMin < dt.startMin + spanMin &&
    dt.startMin < p.startMin + (p.durationMin || POINT_TASK_SPAN_MIN)
  ) || (!dt.completed && clashesWithEvent(input.placedBlocks, dt.startMin, dt.startMin + spanMin)));
  const energy = classifyScientificTaskEnergy(dt.title);
  if (energy === 'deep_focus') input.deepWorkRanges.push([dt.startMin, dt.startMin + spanMin]);
  input.placedBlocks.push({
    id: `placed_daytask_${dt.id}`,
    kind: 'task',
    sourceId: dt.id,
    title: dt.title,
    emoji: dt.emoji ?? DEFAULT_EMOJI,
    startMin: dt.startMin,
    endMin: dt.startMin + dur,
    durationMin: dur,
    completed: dt.completed,
    energyCategory: energy,
    dayTaskId: dt.id,
    ...(dt.allowOverlap && { allowOverlap: true }),
    ...(clashes && { taskClash: true }),
    ...(dt.prayerAnchor && { prayerAnchor: dt.prayerAnchor }),
    ...(dt.gridVisibility === 'system' && { systemTask: true }),
  });
}

function trayUntimed(input: PlaceDayTasksInput, dt: UntimedDayTask): void {
  input.unplacedBlocks.push({
    id: `unplaced_daytask_${dt.id}`,
    kind: 'task',
    sourceId: dt.id,
    title: dt.title,
    emoji: dt.emoji ?? DEFAULT_EMOJI,
    durationMin: dt.durationMin ?? 0,
    requestedStartMin: dt.requestedStartMin,
    conflictKind: 'anchor_unavailable',
    conflictReasonAr: dt.rolledOver ? ROLLED_OVER_REASON_AR : UNTIMED_REASON_AR,
    suggestedSlot: null,
    dayTaskId: dt.id,
    ...urgencyOf(dt),
  });
}

/** Call after fixed events and before habits, so auto-placed habits yield to timed DayTasks. */
export function placeDayTasks(input: PlaceDayTasksInput): void {
  for (const dt of [...input.timed].sort((a, b) => a.startMin - b.startMin)) placeTimed(input, dt);
  for (const dt of input.untimed) trayUntimed(input, dt);
}
