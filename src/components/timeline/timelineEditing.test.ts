import { describe, expect, it, vi } from 'vitest';

vi.mock('../../firebase/core', () => ({ auth: { currentUser: null }, db: {} }));
vi.mock('firebase/auth', () => ({ onAuthStateChanged: () => () => undefined }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), deleteDoc: vi.fn(), doc: vi.fn(), onSnapshot: vi.fn(), setDoc: vi.fn(),
}));

import type { DynamicHabit, GeoLocation, GoogleCalendarEventItem, LifeProfile, ScheduleBlock } from '../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../../engines/lifeRhythmEngine';
import { applyLocalMoves, localMoveKey } from '../../engines/rhythm/localMoves';
import { buildTomorrowTimeline } from '../../engines/rhythm/tomorrowTimeline';
import { clean, normalize, type DayTask } from '../dashboard/useDayTasks';
import { useTimelineMoves } from '../dashboard/useTimelineMoves';
import { cardHitZones } from './cardHitZones';

const TZ = 'Africa/Cairo';
const location: GeoLocation = { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.0444, lng: 31.2357, tzOffsetHours: 2, timeZone: TZ };
const profile: LifeProfile = { ...DEFAULT_LIFE_PROFILE, workEnabled: false, fastingDays: [] };
const TODAY = '2026-12-03';
const TOMORROW = '2026-12-04';
const task: DayTask = { id: 't1', title: 'x', completed: false, listId: 'عام', priority: 'medium', subtasks: [], createdAt: 1, updatedAtMs: 1, dueDate: TOMORROW, scheduledDate: TOMORROW, scheduledTime: '10:00' };

/** The hook uses no React hooks, so it can be driven directly with in-memory state. */
function setup(targetDate: string, tasks: DayTask[] = [task]) {
  const state = { starts: {} as Record<string, number>, durations: {} as Record<string, number>, unplaced: {} as Record<string, boolean> };
  const setter = <K extends keyof typeof state>(k: K) => (v: unknown) => {
    state[k] = (typeof v === 'function' ? (v as (p: unknown) => unknown)(state[k]) : v) as (typeof state)[K];
  };
  const spies = {
    patch: vi.fn(),
    toast: vi.fn(),
    habit: vi.fn(),
    calendar: vi.fn(async () => ({ googleSynced: true, results: [] })),
  };
  const moves = useTimelineMoves({
    targetDate, calendarConnected: true, setIsSyncingAutoPlace: () => {},
    setAutoPlacedBlockStarts: setter('starts'), setAutoPlacedBlockDurations: setter('durations'), setUnplacedLocalBlockIds: setter('unplaced'),
    onUpdateHabit: spies.habit, onExecuteCalendarActions: spies.calendar, showToast: spies.toast,
    onPatchDayTask: spies.patch, getDayTaskDurationMin: (id) => tasks.find((t) => t.id === id)?.durationMin,
  });
  return { moves, state, spies };
}

const move = (s: ReturnType<typeof setup>, durationMin: number) =>
  s.moves.handleCommitTimelineItemMove({ kind: 'task', title: 'x', durationMin, dayTaskId: 't1' }, { startMin: 660, time24: '11:00' });

describe('cardHitZones', () => {
  it('short touch cards are all body', () => {
    for (const heightPx of [18, 25, 30]) {
      for (const widthPx of [125, 249]) {
        expect(cardHitZones({ heightPx, widthPx, coarse: true })).toEqual({ resizePx: 0, gripPx: 0, bodyFraction: 1 });
      }
    }
  });
  it('roomy touch cards keep at least 60% body', () => {
    for (const heightPx of [40, 60, 126]) {
      for (const widthPx of [125, 249]) {
        const z = cardHitZones({ heightPx, widthPx, coarse: true });
        expect(z.bodyFraction).toBeGreaterThanOrEqual(0.6);
        expect(z.resizePx).toBe(Math.min(14, heightPx * 0.25));
        expect(z.gripPx).toBe(widthPx >= 160 ? 28 : 0);
      }
    }
  });
  it('mouse zones keep the previous sizes', () => {
    const sizes = [18, 30, 40, 54, 126].map((heightPx) => {
      const z = cardHitZones({ heightPx, widthPx: 249, coarse: false });
      return [z.resizePx, z.gripPx];
    });
    expect(sizes).toEqual([[6, 18], [11, 28], [14, 28], [22, 28], [22, 28]]);
  });
});

describe('day task duration', () => {
  it('moving a point task saves only the new schedule', async () => {
    const s = setup(TOMORROW);
    await move(s, 5);
    expect(s.spies.patch).toHaveBeenCalledWith('t1', { scheduledDate: TOMORROW, scheduledTime: '11:00' });
  });
  it('resizing to 30 saves 30, surviving clean and normalize', async () => {
    const s = setup(TOMORROW);
    await move(s, 30);
    const patch = s.spies.patch.mock.calls[0][1];
    expect(patch).toEqual({ scheduledDate: TOMORROW, scheduledTime: '11:00', durationMin: 30 });
    expect(normalize(clean({ ...task, ...patch }), 't1').durationMin).toBe(30);
  });
  it('undoing a resize returns to a point task', async () => {
    const s = setup(TOMORROW, [{ ...task, durationMin: 30 }]);
    await move(s, 0);
    expect(clean({ ...task, ...s.spies.patch.mock.calls[0][1] })).not.toHaveProperty('durationMin');
  });
  it('legacy tasks render as 0 and resized ones get a matching end', () => {
    const build = (t: DayTask) =>
      buildTomorrowTimeline({ tomorrowIso: TOMORROW, location, timeZone: TZ, profile, dayTasks: [t] })
        .model.placedBlocks.find((p) => p.dayTaskId === 't1')!;
    expect(build(normalize(clean(task), 't1'))).toMatchObject({ startMin: 600, endMin: 600, durationMin: 0 });
    expect(build({ ...task, durationMin: 30 })).toMatchObject({ startMin: 600, endMin: 630, durationMin: 30 });
  });
});

describe('editing tomorrow', () => {
  const block = (googleEventId?: string) => ({ id: 'b1', startMin: 600, durationMin: 30, googleEventId }) as ScheduleBlock;
  const habit = {
    id: 'h1', title: 'h', status: 'active', anchor: 'any-free-slot', durationMin: 15,
    dailyOverrides: { [TODAY]: { startMin: 480 } },
  } as unknown as DynamicHabit;
  const slot = { startMin: 660, time24: '11:00' };

  it('writes only tomorrow, leaving today untouched', async () => {
    const s = setup(TOMORROW);
    s.state.starts[localMoveKey(TODAY, 'b1')] = 540;
    await s.moves.handleCommitTimelineItemMove({ kind: 'event', title: 'e', durationMin: 45, scheduleBlock: block() }, slot);
    expect(s.state.starts).toEqual({ [localMoveKey(TODAY, 'b1')]: 540, [localMoveKey(TOMORROW, 'b1')]: 660 });
    expect(applyLocalMoves([block()], TODAY, s.state, 1380)[0]).toMatchObject({ startMin: 540, durationMin: 30 });
    expect(applyLocalMoves([block()], TOMORROW, s.state, 1380)[0]).toMatchObject({ startMin: 660, durationMin: 45 });

    await s.moves.handleCommitTimelineItemMove({ kind: 'event', title: 'e', durationMin: 45, scheduleBlock: block('g1') }, slot);
    expect(s.spies.calendar).toHaveBeenCalledWith([expect.objectContaining({ eventId: 'g1', dateIso: TOMORROW })], { silent: true });
    await s.moves.handleCommitTimelineItemMove({ kind: 'task', title: 'x', durationMin: 30, dayTaskId: 't1' }, slot);
    expect(s.spies.patch).toHaveBeenCalledWith('t1', expect.objectContaining({ scheduledDate: TOMORROW, scheduledTime: '11:00' }));

    await s.moves.handleCommitHabitMove(habit, 'today', { startMin: 660, durationMin: 15, suggestedAnchor: habit.anchor });
    const overrides = s.spies.habit.mock.calls[0][1].dailyOverrides;
    expect(overrides[TODAY]).toEqual({ startMin: 480 });
    expect(overrides[TOMORROW]).toMatchObject({ startMin: 660 });
  });

  it('shows a local move on the built tomorrow timeline', () => {
    const ev = { id: 'g1', summary: 'e', start: `${TOMORROW}T10:00:00+02:00`, end: `${TOMORROW}T10:30:00+02:00` } as GoogleCalendarEventItem;
    const localMoves = { starts: { [localMoveKey(TOMORROW, 'gcal_primary_g1')]: 960 }, durations: {}, unplaced: {} };
    const t = buildTomorrowTimeline({ tomorrowIso: TOMORROW, location, timeZone: TZ, profile, calendarEvents: [ev], localMoves });
    expect(t.model.placedBlocks.find((p) => p.title === 'e')?.startMin).toBe(960);
  });

  it('keeps a failed Google move locally and warns once', async () => {
    const s = setup(TOMORROW);
    s.spies.calendar.mockRejectedValueOnce(new Error('PATCH failed'));
    await s.moves.handleCommitTimelineItemMove({ kind: 'event', title: 'e', durationMin: 45, scheduleBlock: block('g1') }, slot);
    expect(s.state.starts[localMoveKey(TOMORROW, 'b1')]).toBe(660);
    expect(s.state.durations[localMoveKey(TOMORROW, 'b1')]).toBe(45);
    expect(s.spies.toast).toHaveBeenCalledExactlyOnceWith(expect.any(String), 'warning');
  });

  it('patches only event details and preserves its leading emoji', async () => {
    const s = setup(TODAY);
    const item = { kind: 'event' as const, title: '📅 Old', googleEventId: 'g1' };
    await expect(s.moves.handleUpdateEventDetails(item, { title: 'New', description: '' })).resolves.toBe(true);
    expect(s.spies.calendar).toHaveBeenCalledWith(
      [{ operation: 'update', eventId: 'g1', title: '📅 New', description: '' }], { silent: true }
    );
  });

  it('never alters adhan times or prayer durations', async () => {
    const before = buildTomorrowTimeline({ tomorrowIso: TOMORROW, location, timeZone: TZ, profile });
    const adhan = before.prayers.map((p) => p.adhanMinutes);
    const durations = structuredClone(profile.prayerDurations);
    const s = setup(TOMORROW);
    await s.moves.handleCommitTimelineItemMove({ kind: 'event', title: 'e', durationMin: 45, scheduleBlock: block() }, slot);
    const after = buildTomorrowTimeline({ tomorrowIso: TOMORROW, location, timeZone: TZ, profile, localMoves: s.state });
    expect(before.prayers.map((p) => p.adhanMinutes)).toEqual(adhan);
    expect(after.prayers.map((p) => p.adhanMinutes)).toEqual(adhan);
    expect(profile.prayerDurations).toEqual(durations);
  });
});
