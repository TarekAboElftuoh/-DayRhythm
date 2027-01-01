/** Screens that describe the same day must agree: tomorrow's card, "القادم", the widget, creative cards, Done, dates and undo. */
import { describe, expect, it, vi } from 'vitest';
import type { GoogleCalendarEventItem, ResolvedHabitPlacement, ScheduleBlock } from '../../../types/dayrhythm';
import { computeTomorrowAlert } from '../../../app/computeTomorrowAlert';
import { sanitizeLifeProfile, sanitizeTravelState } from '../../../app/sanitizers';
import { buildWidgetSnapshot } from '../../../app/widgetSnapshotBuilder';
import { blocksInDayWindow, hasEnded } from '../../../components/dashboard/dayWindow';
import { useTimelineMoves } from '../../../components/dashboard/useTimelineMoves';
import { selectView } from '../../../components/tasks/taskViews';
import { sanitizeDynamicHabit } from '../../../firebase/habitSanitizers';
import { setActiveTimeZone } from '../../prayer/activeTimeZone';
import { calendarEventsToBlocks } from '../../rhythm/calendarEventBlocks';
import { creativeFreeSlots } from '../../rhythm/creativePlacements';
import { savedEventMinutes } from '../../rhythm/eventOnDate';
import { collectUpNextItems } from '../../rhythm/upNextCandidates';
import { rankUpNext } from '../../rhythm/upNextRank';
import { zonedMinuteToEpochMs } from '../../rhythm/zonedAlarmTime';
import { task } from '../simulation/fixtures.test-helpers';
import { liveDay } from './live.test-helpers';
import { buildDay, CITIES, makeWorld, overlapsAny } from './world.test-helpers';

const TZ = 'Africa/Cairo';
const travelOff = sanitizeTravelState({});
/** Far west of its zone: in June Isha falls after midnight. */
const coruna = { ...CITIES.london, lat: 43.37, lng: -8.4, timeZone: 'Europe/Madrid' };

describe('tomorrow card', () => {
  const flight = (start: string, end: string, patch = {}) => ({ id: 'f', summary: 'رحلة طيران', description: '', start, end, ...patch }) as GoogleCalendarEventItem;
  const alert = (ev: GoogleCalendarEventItem, iso: string, zone: string) => computeTomorrowAlert([ev], iso, 6, null, zone);

  it('reads the day and the hour on the app clock, not the text or the device', () => {
    const ev = flight('2026-01-11T03:00:00+02:00', '2026-01-11T05:00:00+02:00');
    expect(alert(ev, '2026-01-10', 'America/New_York')?.detailAr).toContain('8:00 م');
    expect(alert(ev, '2026-01-11', 'America/New_York')).toBeNull();
    expect(alert(ev, '2026-01-11', TZ)?.detailAr).toContain('3:00 ص');
  });

  it('knows the later days of an all-day trip', () => {
    const trip = flight('2026-01-10', '2026-01-13', { isAllDay: true });
    expect(alert(trip, '2026-01-11', TZ)).not.toBeNull();
    expect(alert(trip, '2026-01-13', TZ)).toBeNull();
  });
});

describe('Isha after midnight', () => {
  const profile = sanitizeLifeProfile({ currentTimeZone: coruna.timeZone!, currentLat: coruna.lat, currentLng: coruna.lng });
  const day = liveDay({ iso: '2026-07-20', location: coruna, timeZone: coruna.timeZone!, profile });
  const nextAt = (nowMin: number) => rankUpNext(collectUpNextItems({
    nowMin, todayCairoIso: day.iso, activeTimeZone: coruna.timeZone!, blocks: [], prayers: day.prayers,
    dailyRhythmPlan: day.plan, lifeProfile: profile, travelState: travelOff, medications: [],
  }), nowMin).main;

  it('stays next in "القادم" and the widget from Maghrib to midnight', () => {
    const isha = day.prayers.find((p) => p.id === 'isha')!;
    expect(isha.adhanMinutes).toBeLessThan(60);
    expect(nextAt(2)?.block).toMatchObject({ id: 'prayer_isha', startMin: isha.alarmMinutes });
    expect(nextAt(1350)?.block).toMatchObject({ id: 'prayer_isha', startMin: isha.alarmMinutes + 1440 });
    const widget = buildWidgetSnapshot({
      nowMs: zonedMinuteToEpochMs(day.iso, 1350, coruna.timeZone!), todayIso: day.iso, timeZone: coruna.timeZone!, sunMode: false, autoSun: false,
      prayers: day.prayers, dailyRhythmPlan: day.plan, tasks: [], resolvedHabits: [], liveBlocks: [],
    });
    expect(widget.prayers.find((p) => p.isNext)).toMatchObject({
      id: 'isha', isPassed: false, epochMs: zonedMinuteToEpochMs(day.iso, isha.adhanMinutes + 1440, coruna.timeZone!),
    });
  });
});

describe('widget and creative cards', () => {
  it('the widget lists only the tasks the app scheduled, at the live time', () => {
    const iso = '2026-01-14';
    const profile = sanitizeLifeProfile({ currentTimeZone: TZ });
    const day = liveDay({ iso, location: CITIES.cairo, timeZone: TZ, profile });
    const tasks = [task('tray', { scheduledDate: iso, scheduledTime: '22:00' }), task('live', { scheduledDate: iso, scheduledTime: '09:00' })];
    const { timeline } = buildWidgetSnapshot({
      nowMs: zonedMinuteToEpochMs(iso, 420, TZ), todayIso: iso, timeZone: TZ, sunMode: false, autoSun: false, prayers: day.prayers,
      dailyRhythmPlan: day.plan, tasks, resolvedHabits: [], liveBlocks: [],
      timedTasks: [{ id: 'live', title: 'live', startMin: 600, completed: false }],
    });
    expect(timeline.map((t) => [t.id, t.startMin])).toEqual([['task_live', 600]]);
  });

  it('creative cards never cover a task or a habit', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const w = makeWorld(seed);
      const day = buildDay(w);
      const habits = day.model.placedBlocks.filter((p) => p.kind === 'habit' && !p.habit?.reminderOnly).map((p) => ({
        habit: p.habit, slot: { startMin: p.startMin, endMin: p.endMin },
      }) as ResolvedHabitPlacement);
      const free = creativeFreeSlots({ prayers: day.prayers, plan: day.plan, profile: w.profile, occupiedBlocks: day.blocks, timed: day.timed, habits });
      const busy = [...day.timed.map((t) => [t.startMin, t.startMin + (t.durationMin || 5)]), ...habits.map((h) => [h.slot!.startMin, h.slot!.endMin])];
      expect(free.filter((f) => overlapsAny([f.startMin, f.endMin], busy as Array<[number, number]>)), `seed ${seed}`).toEqual([]);
    }
  });
});

describe('small hours, dates and undo', () => {
  const block = (id: string, startMin: number, durationMin: number) => ({ id, startMin, durationMin }) as ScheduleBlock;

  it('shows what runs before wake-up now, and calls it over after it', () => {
    const list = [block('party', 0, 40), block('ride', 45, 30), block('work', 540, 60)];
    expect(blocksInDayWindow(list, 10, 305).map((b) => b.id)).toEqual(['party', 'ride', 'work']);
    expect(blocksInDayWindow(list, 50, 305).map((b) => b.id)).toEqual(['ride', 'work']);
    expect(blocksInDayWindow(list, 600, 305).map((b) => b.id)).toEqual(['work']);
    expect([hasEnded(45, 30, 600), hasEnded(540, 90, 600), hasEnded(0, 0, 0)]).toEqual([true, false, false]);
  });

  it('counts a task done today on the app clock', () => {
    setActiveTimeZone('Pacific/Kiritimati');
    const completedAt = Date.parse('2026-01-09T11:00:00Z'); // 10 Jan 01:00 there
    const done = task('d', { completed: true, completedAt, scheduledDate: '2026-01-10' });
    expect(selectView([done], 'today', '2026-01-10', completedAt).map((t) => t.id)).toEqual(['d']);
    setActiveTimeZone(TZ);
  });

  it('keeps the length of an event across the repeated autumn hour', () => {
    const ev = { id: 'x', summary: 'x', description: '', start: '2026-10-29T23:30:00+03:00', end: '2026-10-29T23:15:00+02:00' };
    expect(calendarEventsToBlocks([ev], '2026-10-29', TZ)[0].durationMin).toBe(45);
  });

  it('moving an event writes its real length back, not the drawn one', () => {
    const b = (startIso: string, endIso: string, durationMin = 0) => ({ startIso, endIso, durationMin });
    expect(savedEventMinutes(b('2026-01-10T10:00:00Z', '2026-01-10T10:00:00Z'), 30)).toBe(0);
    expect(savedEventMinutes(b('2026-01-10T10:00:00Z', '2026-01-11T12:00:00Z'), 30)).toBe(1560);
    expect(savedEventMinutes(b('2026-01-10T10:00:00Z', '2026-01-10T10:00:00Z'), 45)).toBe(45);
    expect(savedEventMinutes(b('2026-01-10T10:00:00Z', '2026-01-10T10:45:00Z', 45), 30)).toBe(30);
  });

  it('undoing a shift gives a flexible habit back its freedom', async () => {
    const update = vi.fn();
    const moves = useTimelineMoves({
      targetDate: '2026-01-10', calendarConnected: false, setIsSyncingAutoPlace: () => {}, setAutoPlacedBlockStarts: () => {},
      setUnplacedLocalBlockIds: () => {}, onUpdateHabit: update, onExecuteCalendarActions: async () => ({ googleSynced: false, results: [] }),
    });
    const habit = sanitizeDynamicHabit({ id: 'h', title: 'h', status: 'active', anchor: 'any-free-slot', durationMin: 20, completedDates: [] });
    await moves.handleCommitHabitMove(habit, 'today', { startMin: 600, durationMin: 20, suggestedAnchor: habit.anchor, restore: true });
    expect(update.mock.calls[0][1].dailyOverrides).toEqual({});
  });
});
