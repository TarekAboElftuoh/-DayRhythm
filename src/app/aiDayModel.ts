import type { DayActionProposal } from '../types/rhythm/aiActions';
import type { DayTask, TaskRolloverMode } from '../types/rhythm/dayTask';
import type { ScheduleBlock } from '../types/dayrhythm';
import { buildDayTimelineModel } from '../engines/rhythm/timelineBuilder';
import { buildCascadeTaskPatches, planCascadeReplan, type CascadeTaskPatch } from '../engines/rhythm/cascadeReplan';
import { dayTaskAutoPlacePatch, gridTasks, selectTimedDayTasksOn, selectUntimedDayTasksOn } from '../engines/rhythm/dayTaskTimeline';
import { applyLocalMoves } from '../engines/rhythm/localMoves';
import { addDaysIso } from '../engines/schedule/travelPause';
import { isBlockingAnchor, isSystemBlockId, type BuildDayTimelineInput, type DayTimelinePlacedItem,
  type DayTimelineUnplacedItem } from '../engines/rhythm/timelineTypes';
import { localBlockMovesSnapshot } from './localBlockMovesStore';

export type DayInput = BuildDayTimelineInput & {
  nowMin: number;
  tasks?: DayTask[];
  rolloverMode?: TaskRolloverMode;
};
type Item = DayTimelinePlacedItem | DayTimelineUnplacedItem;
export interface DayMove {
  item: Item;
  startMin?: number;
  durationMin: number;
}

export function buildAiDayModel(input: DayInput) {
  const moves = localBlockMovesSnapshot();
  const blocks = applyLocalMoves(input.blocks ?? [], input.todayIso, { ...moves, unplaced: {} }, input.plan.bedtimeMin);
  const { tasks, rolloverMode, todayIso, prayers, profile, weekday } = input;
  const ctx = { prayers, profile, weekday };
  return buildDayTimelineModel({
    ...input, blocks,
    dayTasks: tasks ? gridTasks(selectTimedDayTasksOn(tasks, todayIso, rolloverMode, ctx)) : input.dayTasks,
    untimedDayTasks: tasks ? gridTasks(selectUntimedDayTasksOn(tasks, todayIso, rolloverMode, ctx)) : input.untimedDayTasks,
  });
}

export function mutableBlock(b: ScheduleBlock, date: string) {
  return !b.isAnchor && !b.isHardBlock && !b.isFridayRitual && !b.isMidnightTail && !b.isAllDay
    && b.travelGroup !== 'A_FIXED' && b.travelGroup !== 'ANCHOR' && b.source !== 'prayer' && !b.emojiPair.includes('🕌')
    && !isSystemBlockId(b.id) && !/^(prayer|locked|adhan)[_:-]/i.test(b.id) && (!b.dateIso || b.dateIso === date);
}

function findItem(items: Item[], id: string) {
  const matches = items.filter(i => i.id === id || i.sourceId === id);
  if (matches.length !== 1) throw new Error('تعذر تحديد العنصر');
  return matches[0];
}

type Placement = Extract<DayActionProposal, { operation: 'shift_day' | 'auto_place' | 'move_item' }>;

export function planAiDay(input: DayInput, action: Placement) {
  const { todayIso, nowMin } = input;
  const model = buildAiDayModel(input);
  const { placedBlocks, unplacedBlocks, lockedBlocks, bedtimeMin, wakeMin } = model;
  const moves: DayMove[] = [];
  const patches: CascadeTaskPatch[] = [];
  if (action.operation === 'shift_day') {
    const plan = planCascadeReplan({ placedBlocks, lockedBlocks, nowMin, bedtimeMin, wakeMin, todayIso, shiftMin: action.minutes });
    patches.push(...buildCascadeTaskPatches(plan, {
      todayIso, tomorrowIso: addDaysIso(todayIso, 1), overflowToTomorrow: action.overflow === 'tomorrow',
    }));
    for (const m of plan.moves) moves.push({ item: m.item, startMin: m.nextStartMin, durationMin: m.durationMin });
    for (const m of plan.overflow) moves.push({ item: m.item, durationMin: m.durationMin });
  } else if (action.operation === 'auto_place') {
    const selected = action.itemIds?.map(id => findItem(unplacedBlocks, id)) ?? unplacedBlocks.filter(i => i.suggestedSlot);
    if (new Set(selected).size !== selected.length) throw new Error('عنصر مكرر');
    for (const item of selected) {
      if (!('suggestedSlot' in item) || !item.suggestedSlot) throw new Error('لا يوجد وقت متاح');
      moves.push({ item, startMin: item.suggestedSlot.startMin, durationMin: item.durationMin });
      if (item.dayTaskId) patches.push({ id: item.dayTaskId, changes: dayTaskAutoPlacePatch(todayIso, item.suggestedSlot.time24) });
    }
  } else {
    const item = findItem([...placedBlocks, ...unplacedBlocks], action.itemId);
    if (!item.habit && (!item.scheduleBlock || item.scheduleBlock.googleEventId || item.scheduleBlock.source === 'google_calendar')) {
      throw new Error('النقل لعادة أو كتلة محلية فقط');
    }
    const [h, m] = action.time24.split(':').map(Number);
    const startMin = h * 60 + m;
    const durationMin = action.durationMin ?? item.durationMin;
    const end = startMin + Math.max(5, durationMin);
    if (startMin < nowMin || (item.habit && durationMin > 240) || placedBlocks.some(other =>
      other !== item && !other.completed && !other.systemTask && !isSystemBlockId(other.sourceId)
      && other.startMin < end && other.endMin > startMin)) throw new Error('الوقت غير متاح');
    moves.push({ item, startMin, durationMin });
  }
  if (!moves.length) throw new Error('لا توجد عناصر قابلة للنقل');
  const locks = [...lockedBlocks.filter(isBlockingAnchor), ...(model.hardIntervals ?? [])];
  for (const { item, startMin, durationMin } of moves) {
    if ((item.scheduleBlock && !mutableBlock(item.scheduleBlock, todayIso)) || ('completed' in item && item.completed))
      throw new Error('عنصر محمي');
    if (startMin === undefined) continue;
    const end = startMin + Math.max(1, durationMin);
    if (startMin < 0 || end > 1440 || locks.some(b => startMin < b.endMin && end > b.startMin))
      throw new Error('يتعارض الموعد مع وقت محمي');
  }
  return { patches, moves };
}
