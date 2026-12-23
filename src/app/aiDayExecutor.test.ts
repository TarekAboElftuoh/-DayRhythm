import { expect, it, vi } from 'vitest';
import { buildDayContext, profileLocationOf } from '../engines/rhythm/dayContext';
import { DEFAULT_LIFE_PROFILE as profile } from '../engines/rhythm/constants';
import { buildDayTimelineModel } from '../engines/rhythm/timelineBuilder';
import { buildCascadeTaskPatches, planCascadeReplan } from '../engines/rhythm/cascadeReplan';
import { localBlockMovesSnapshot } from './localBlockMovesStore';
import { buildAiDayModel, type DayInput } from './aiDayModel';
import { executeDayActions } from './aiDayExecutor';
import type { ScheduleBlock } from '../types/dayrhythm';


it.each(['tray','tomorrow'])('matches Home overflow destination %s', async overflow => {
  const last = home.freeWindows.filter(w => w.durationMin >= 20).at(-1)!;
  const start = Math.floor(last.endMin / 5) * 5 - 15;
  const d = deps({ dayTasks: [{ id: 'late', title: 'late', startMin: start, durationMin: 10, completed: false }] });
  await executeDayActions([{ ...shift, minutes: 120, overflow }], d);
  expect(d.patchTasks).toHaveBeenCalledWith([{ id: 'late', changes: {
    scheduledDate: overflow === 'tomorrow' ? '2027-06-21' : todayIso, scheduledTime: undefined, rolledOver: undefined,
  } }]);
});

it('stops before local writes when a calendar update fails', async () => {
  const d = deps({ blocks: [{ ...block, id: 'cloud', googleEventId: 'event', source: 'google_calendar' }],
    dayTasks: [{ id: 't', title: 'next', startMin: startMin + 20, durationMin: 10, completed: false }] });
  d.calendar.mockResolvedValue({ googleSynced: false });
  await expect(executeDayActions([shift], d)).rejects.toThrow();
  expect(d.calendar).toHaveBeenCalledOnce();
  expect(d.patchTasks).not.toHaveBeenCalled();
});
const todayIso = '2027-06-20';
const timeZone = 'Africa/Cairo';
const { prayers, plan } = buildDayContext({ iso: todayIso, profile, timeZone, location: profileLocationOf(profile) });
const base: DayInput = { todayIso, timeZone, profile, prayers, plan, nowMin: 360 };
const home = buildDayTimelineModel(base);
const window = home.freeWindows.find(w => w.durationMin > 100 && w.startMin >= 360)!;
const startMin = Math.ceil(window.startMin / 5) * 5 + 10;
const block: ScheduleBlock = { id: 'local1', startMin, durationMin: 20, minDurationMin: 5, completed: false,
  deleted: false, isAnchor: false, travelGroup: 'B_WORK', canShiftEvening: true, emojiPair: '', categoryAr: 'لقاء' };
const deps = (extra: Partial<DayInput>) => ({
  read: () => ({ ...base, ...extra }), patchTasks: vi.fn(), updateHabit: vi.fn(),
  calendar: vi.fn(async () => ({ googleSynced: true })), completeBlock: vi.fn(), deleteBlock: vi.fn(), restoreBlock: vi.fn(),
});
const shift = { operation: 'shift_day', minutes: 15, overflow: 'tray' };

it('uses Home placement, cascade and task patches with Home unmounted', async () => {
  const d = deps({ dayTasks: [{ id: 't', title: 'task', startMin, durationMin: 20, completed: false }] });
  const model = buildDayTimelineModel(d.read());
  expect(buildAiDayModel(d.read())).toEqual(model);
  const plan = planCascadeReplan({ ...model, todayIso, nowMin: base.nowMin, shiftMin: 15 });
  expect(plan.moves).toHaveLength(1);
  await executeDayActions([shift], d);
  expect(d.patchTasks).toHaveBeenCalledWith(buildCascadeTaskPatches(plan, { todayIso }));
});

it('places only named untimed tasks, never accepts unknown targets', async () => {
  const d = deps({ untimedDayTasks: ['a','b'].map(id => ({ id, title: id, requestedStartMin: null })) });
  const [a] = buildAiDayModel(d.read()).unplacedBlocks;
  const operation = 'auto_place';
  await expect(executeDayActions([{ operation, itemIds: [a.id, 'missing'] }], d)).rejects.toThrow();
  expect(d.patchTasks).not.toHaveBeenCalled();
  await executeDayActions([{ operation, itemIds: [a.id] }], d);
  expect(d.patchTasks).toHaveBeenCalledWith([{ id: a.dayTaskId, changes: expect.objectContaining({
    scheduledDate: todayIso, scheduledTime: a.suggestedSlot?.time24,
  }) }]);
});

it('writes calendar dates and date-scoped local moves separately', async () => {
  const d = deps({ blocks: [{ ...block, id: 'google', googleEventId: 'e', source: 'google_calendar' }] });
  await executeDayActions([shift], d);
  expect(d.calendar).toHaveBeenCalledWith([expect.objectContaining({ eventId: 'e', dateIso: todayIso })]);
  await executeDayActions([shift], deps({ blocks: [block] }));
  expect(localBlockMovesSnapshot().starts[todayIso + '|local1']).toBe(startMin + 15);
});

const time = (m: number) => new Date(m * 60000).toISOString().slice(11, 16);
it('moves one habit today only and refuses a prayer collision', async () => {
  const d = deps({ habits: [{ id: 'h', title: 'read', anchor: 'any-free-slot', status: 'active', durationMin: 10,
    fixedTime24: time(startMin), completedDates: [] }] });
  const move = { operation: 'move_item', itemId: buildAiDayModel(d.read()).placedBlocks.find(b => b.habit)?.id };
  const prayer = home.lockedBlocks.find(b => b.kind === 'prayer' && b.startMin > 600)!;
  await expect(executeDayActions([{ ...move, time24: time(Math.ceil(prayer.startMin / 5) * 5) }], d)).rejects.toThrow();
  expect(d.updateHabit).not.toHaveBeenCalled();
  await executeDayActions([{ ...move, time24: time(startMin + 20) }], d);
  expect(d.updateHabit).toHaveBeenCalledWith('h', expect.objectContaining({
    dailyOverrides: { [todayIso]: expect.objectContaining({ startMin: startMin + 20 }) },
  }));
});

it.each(['complete_block','delete_block','restore_block'])('restricts %s to local mutable blocks', async operation => {
  const row = { ...block, deleted: operation === 'restore_block' };
  const items = [{ operation, blockId: row.id }];
  const d = deps({ blocks: [row] });
  await executeDayActions(items, d);
  expect(operation === 'delete_block' ? d.deleteBlock : operation === 'restore_block' ? d.restoreBlock : d.completeBlock)
    .toHaveBeenCalledWith(row.id);
  await expect(executeDayActions(items, deps({ blocks: [{ ...row, source: 'prayer' }] }))).rejects.toThrow();
});

it('refuses undo without an approved log', async () => {
  const items = [{ operation: 'undo_last' }];
  await expect(executeDayActions(items, deps({}))).rejects.toThrow();
  const undoLast = vi.fn();
  await executeDayActions(items, { ...deps({}), undoLast });
  expect(undoLast).toHaveBeenCalledOnce();
});
