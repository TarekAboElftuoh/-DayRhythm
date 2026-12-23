import { parseAll } from '../ai/actions/common';
import { sanitizeDayAction } from '../ai/actions/day';
import type { CalendarActionProposal, DynamicHabit } from '../types/dayrhythm';
import type { CascadeTaskPatch } from '../engines/rhythm/cascadeReplan';
import { buildHabitMovePatch } from '../engines/rhythm/habitMovePatch';
import { localMoveKey } from '../engines/rhythm/localMoves';
import { formatMinutes24h } from '../engines/prayer/formatting';
import { cancelSnoozeTimersForTarget } from './alertSnoozeTimers';
import { localBlockMovesSnapshot, setAutoPlacedBlockDurations, setAutoPlacedBlockStarts } from './localBlockMovesStore';
import { mutableBlock, planAiDay, type DayInput } from './aiDayModel';

type Done = void | Promise<void>;
export interface AiDayDeps {
  read: () => DayInput;
  patchTasks: (patches: CascadeTaskPatch[]) => Done;
  updateHabit: (id: string, patch: Partial<DynamicHabit>) => Done;
  calendar: (actions: CalendarActionProposal[]) => Promise<{ googleSynced: boolean }>;
  completeBlock: (id: string) => Done;
  deleteBlock: (id: string) => Done;
  restoreBlock: (id: string) => Done;
  /** Supplied once the approved batch undo log is available. */
  undoLast?: () => Done;
}

/** Rebuild from live inputs at approval time, even when Home is unmounted. */
export async function executeDayActions(items: readonly unknown[], deps: AiDayDeps) {
  const actions = parseAll(items, sanitizeDayAction, 'تعديل اليوم غير صالح');
  if (actions.length !== 1) throw new Error('تعديل واحد في كل مرة');
  const [action] = actions;
  if (action.operation === 'undo_last') {
    if (!deps.undoLast) throw new Error('لا يوجد تعديل للتراجع عنه');
    return deps.undoLast();
  }
  const input = deps.read();
  const { todayIso } = input;
  if ('blockId' in action) {
    const matches = input.blocks?.filter(b => b.id === action.blockId);
    const block = matches?.length === 1 ? matches[0] : undefined;
    if (!block || !mutableBlock(block, todayIso) || block.googleEventId || block.source === 'google_calendar'
      || block.deleted !== (action.operation === 'restore_block')) throw new Error('كتلة غير متاحة');
    if (action.operation === 'restore_block') return deps.restoreBlock(block.id);
    if (action.operation === 'delete_block') return deps.deleteBlock(block.id);
    if (block.completed) throw new Error('الكتلة مكتملة');
    return deps.completeBlock(block.id);
  }
  const { moves, patches } = planAiDay(input, action);
  const before = localBlockMovesSnapshot();
  const synced: string[] = [];
  const calendar: CalendarActionProposal[] = [];
  const habits: [string, Partial<DynamicHabit>][] = [];
  const starts: Record<string, number> = {};
  const durations: Record<string, number> = {};
  for (const { item, startMin, durationMin } of moves) {
    if (item.dayTaskId) continue;
    const { habit, scheduleBlock: block } = item;
    if (habit) {
      const anchor = 'suggestedSlot' in item ? item.suggestedSlot?.suggestedAnchor : undefined;
      const patch = startMin === undefined
        ? { dailyOverrides: { ...habit.dailyOverrides, [todayIso]: { unplaced: true, updatedAtMs: Date.now() } } }
        : buildHabitMovePatch(habit, 'today', { startMin, durationMin, mode: 'move', suggestedAnchor: anchor ?? habit.anchor }, todayIso);
      habits.push([habit.id, patch]);
    } else if (block) {
      if (block.googleEventId && startMin !== undefined) {
        synced.push(localMoveKey(todayIso, block.id));
        calendar.push({ operation: 'update', eventId: block.googleEventId, calendarId: block.googleCalendarId,
          title: item.title, dateIso: todayIso, startTime24: formatMinutes24h(startMin), durationMinutes: durationMin });
      } else {
        const key = localMoveKey(todayIso, block.id);
        starts[key] = startMin ?? input.plan.bedtimeMin;
        durations[key] = durationMin;
      }
    } else throw new Error('عنصر غير قابل للنقل');
  }
  if (calendar.length && !(await deps.calendar(calendar)).googleSynced) throw new Error('تعذرت مزامنة التقويم');
  // Drop only the local overrides superseded by this sync. Keep any concurrent drag.
  if (synced.length) {
    const clear = (prior: Record<string, number>) => (current: Record<string, number>) => {
      const next = { ...current };
      for (const key of synced) if (current[key] === prior[key]) delete next[key];
      return next;
    };
    setAutoPlacedBlockStarts(clear(before.starts));
    setAutoPlacedBlockDurations(clear(before.durations));
  }
  if (patches.length) await deps.patchTasks(patches);
  for (const [id, patch] of habits) await deps.updateHabit(id, patch);
  if (Object.keys(starts).length) {
    setAutoPlacedBlockStarts(prev => ({ ...prev, ...starts }));
    setAutoPlacedBlockDurations(prev => ({ ...prev, ...durations }));
  }
  for (const { item } of moves) {
    cancelSnoozeTimersForTarget({ blockId: item.scheduleBlock?.id ?? item.id, dayTaskId: item.dayTaskId });
  }
}
