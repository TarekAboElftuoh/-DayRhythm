import type {
  AppLanguage,
  DailyRhythmPlan,
  DynamicHabit,
  DynamicHabitAnchor,
  FreeWindow,
  LifeProfile,
  PrayerTimeItem,
  ScheduleBlock,
} from '../../types/dayrhythm';
import type {
  DayTimelineGhostSlot,
  DayTimelineLockedBlock,
  DayTimelineModel,
  DayTimelinePlacedItem,
  DayTimelineUnplacedItem,
} from '../../engines/lifeRhythmEngine';
import { classifyScientificTaskEnergy, type TimelineMedSlot } from '../../engines/rhythm/timelineTypes';
import { buildOccupiedScheduleBlocks, isBackgroundPlacedItem } from '../../engines/rhythm/occupiedSchedule';
import type { DayTaskSchedulePatch } from '../../engines/rhythm/dayTaskTimeline';
import type { DragMode } from '../../engines/rhythm/resizeClamp';

export interface DayTimelineViewProps {
  model: DayTimelineModel;
  /** Full day placed blocks (including completed) for editor conflict/occupied checks. */
  occupiedPlacedBlocks?: DayTimelinePlacedItem[];
  prayers: PrayerTimeItem[];
  plan: DailyRhythmPlan;
  profile: LifeProfile;
  todayIso: string;
  tomorrowIso?: string;
  language: AppLanguage;
  nowMinutes: number;
  isSyncingAutoPlace?: boolean;
  onToggleBlockComplete: (blockId: string) => void;
  onToggleHabitToday?: (habitId: string) => void;
  onToggleHabitLockMerge?: (habitId: string) => void;
  /** Timed DayTask toggle: the handler reads the live `completed` from the store, never from the item. */
  onToggleDayTask?: (item: DayTimelinePlacedItem) => void;
  /** Shown on المنتهي rows: returns the item to today's active schedule. */
  onRestoreItem?: (item: DayTimelinePlacedItem) => void;
  onDeleteEventBlock?: (item: DayTimelinePlacedItem) => void;
  onTriggerAlert?: (title: string, emoji: string) => void;
  onConfirmAutoPlace: (items: DayTimelineUnplacedItem[]) => Promise<void> | void;
  onCommitHabitMove?: (
    habit: DynamicHabit,
    scope: 'today' | 'permanent',
    slot: { startMin: number; durationMin: number; suggestedAnchor: DynamicHabitAnchor; mode?: DragMode; restore?: true }
  ) => Promise<void> | void;
  onCommitItemMove?: (
    item: {
      kind: 'task' | 'event';
      title: string;
      durationMin: number;
      scheduleBlock?: ScheduleBlock;
      dayTaskId?: string;
    },
    slot: { startMin: number; time24: string }
  ) => Promise<void> | void;
  onMoveToUnplaced?: (item: DayTimelinePlacedItem) => Promise<void> | void;
  /** Deletes a DayTask from the store (editor and tray). */
  onDeleteDayTask?: (dayTaskId: string) => void;
  calendarConnected?: boolean;
  /** Event title/description save from the block editor; false = not saved. */
  onUpdateEventDetails?: (item: DayTimelinePlacedItem, details: { title: string; description?: string }) => Promise<boolean>;
  /** "ترحيل" from تحتاج توظيف: targetIso is the chosen day (YYYY-MM-DD). */
  onPostponeUnplaced?: (item: DayTimelineUnplacedItem, targetIso: string) => Promise<void> | void;
  /** Tapping an empty free gap opens creation pre-filled with startMin and durationMin. */
  onSelectFreeGap?: (gap: FreeWindow) => void;
  /** Atomic batch patch for DayTasks (used by +15m cascade apply and single-step undo). */
  /** Moves tasks for today only and returns the exact undo. */
  onBatchPatchDayTasks?: (entries: ReadonlyArray<{ readonly id: string; readonly changes: DayTaskSchedulePatch }>) => (() => void) | void;
}

export interface HabitDragToastState {
  id: number;
  habit: DynamicHabit;
  emoji: string;
  prevStartMin: number;
  prevDurationMin: number;
  prevAnchor: DynamicHabitAnchor;
  nextStartMin: number;
  nextDurationMin: number;
  suggestedAnchor: DynamicHabitAnchor;
  mode?: DragMode;
}

export type TimelineRenderNode =
  | { kind: 'locked'; sortMin: number; data: DayTimelineLockedBlock }
  | { kind: 'placed'; sortMin: number; data: DayTimelinePlacedItem }
  | { kind: 'ghost'; sortMin: number; data: DayTimelineGhostSlot };

export const getStoredShowSystemEvents = (): boolean => {
  try { const s = localStorage.getItem('dayrhythm_show_system_events'); return s === null ? true : s === 'true'; } catch { return true; }
};

export const SPRING_SNAPPY = { type: 'spring', stiffness: 380, damping: 30 } as const;

/** Shapes an unplaced item like a placed one so the editor and the done-toggle can reuse their handlers. */
export function toPlacedFromUnplaced(item: DayTimelineUnplacedItem, fallbackStartMin: number): DayTimelinePlacedItem {
  const startMin = item.requestedStartMin ?? item.suggestedSlot?.startMin ?? fallbackStartMin;
  return {
    id: item.id,
    kind: item.kind,
    sourceId: item.sourceId,
    title: item.title,
    emoji: item.emoji,
    startMin,
    endMin: startMin + item.durationMin,
    durationMin: item.durationMin,
    completed: false,
    energyCategory: classifyScientificTaskEnergy(item.title),
    googleEventId: item.googleEventId,
    googleCalendarId: item.googleCalendarId,
    habitId: item.habit?.id,
    scheduleBlockId: item.scheduleBlock?.id,
    habit: item.habit,
    scheduleBlock: item.scheduleBlock,
    dayTaskId: item.dayTaskId,
  };
}

export interface PositionedSlice<T> {
  key: string;
  data: T;
  topPx: number;
  heightPx: number;
  startMin: number;
  endMin: number;
}

export function formatHourRulerLabel(hour24: number, language: AppLanguage): string {
  const period = language === 'en' ? (hour24 >= 12 ? 'PM' : 'AM') : hour24 >= 12 ? 'م' : 'ص';
  const h12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  return `${h12} ${period}`;
}

export function clampToDaySlices<T>(
  rawStart: number,
  rawEnd: number,
  id: string,
  data: T,
  minPx: number,
  pxPerMin: number
): PositionedSlice<T>[] {
  const MINUTES_PER_DAY = 1440;
  const GRID_HEIGHT_PX = MINUTES_PER_DAY * pxPerMin;
  const duration = Math.max(1, rawEnd - rawStart);
  const start = ((rawStart % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  const end = start + duration;

  if (end <= MINUTES_PER_DAY) {
    const heightPx = Math.max(minPx, Math.min(GRID_HEIGHT_PX - start * pxPerMin, duration * pxPerMin));
    return [{ key: id, data, topPx: start * pxPerMin, heightPx, startMin: start, endMin: end }];
  }

  const firstDur = MINUTES_PER_DAY - start;
  const secondDur = Math.min(MINUTES_PER_DAY, end - MINUTES_PER_DAY);
  const slices: PositionedSlice<T>[] = [
    { key: `${id}-p1`, data, topPx: start * pxPerMin, heightPx: Math.max(minPx, firstDur * pxPerMin), startMin: start, endMin: MINUTES_PER_DAY },
  ];
  if (secondDur > 0) {
    slices.push({ key: `${id}-p2`, data, topPx: 0, heightPx: Math.max(minPx, secondDur * pxPerMin), startMin: 0, endMin: secondDur });
  }
  return slices;
}

export function toOccupiedScheduleBlocks(
  placed: DayTimelinePlacedItem[],
  excludeId: string
): ScheduleBlock[] {
  return buildOccupiedScheduleBlocks(placed, { excludeId });
}

export interface BackgroundGridItem {
  id: string;
  title: string;
  emoji: string;
  startMin: number;
  endMin: number;
  durationMin: number;
  subtitleAr?: string;
  med?: TimelineMedSlot;
}

export const isBackgroundTimelineItem = isBackgroundPlacedItem;
