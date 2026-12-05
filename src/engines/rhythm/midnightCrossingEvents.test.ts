import { describe, expect, it, vi } from 'vitest';
import type { DailyRhythmPlan, GoogleCalendarEventItem } from '../../types/dayrhythm';
import { calendarEventsToBlocks } from './calendarEventBlocks';
import { computeFreeWindows } from './freeWindows';
import { useTimelineMoves } from '../../components/dashboard/useTimelineMoves';
import type { DayTimelineUnplacedItem } from './timelineTypes';

const DAY1 = '2026-12-05';
const DAY2 = '2026-12-06';
const ev = (start: string, end: string): GoogleCalendarEventItem =>
  ({ id: 'night', summary: 'Night shift', start, end, description: '' });
const plan: DailyRhythmPlan = {
  dayStartMin: 300, wakeMin: 300, sunriseMin: 400, maghribMin: 1020, bedtimeMin: 1380,
  qailulahStartMin: null, qailulahDurationMin: 0, suhoorStartMin: null,
  isFastingToday: false, isFastingTomorrow: false, isRamadan: false, fastingReasonAr: '',
  heatBonusMl: 0, normalTargetMl: 2000, fastingMinTargetMl: 1500, activeTargetMl: 2000,
  normalTargetCups: 8, fastingTargetCups: 6, activeTargetCups: 8, cupSizeMl: 250, hydrationSlots: [],
  coreNightSleepMin: 360, totalSleepMin: 360, eveningStudyTrimMin: 0,
  sleepDebtMinutes: 0, nightlyRecoveryMin: 0, sleepDebtPlanAr: null, sleepAdviceAr: '',
  conflictWarningAr: null, autoAdaptationProposalAr: null, isWorkDayToday: false,
};
const free = (events: GoogleCalendarEventItem[], todayIso: string) =>
  computeFreeWindows({ prayers: [], plan, calendarEvents: events, todayIso, timeZone: 'UTC' });

describe('midnight-crossing calendar events', () => {
  const short = ev(`${DAY1}T23:50:00Z`, `${DAY2}T00:20:00Z`);

  it('shows the tail on day 2 under the same id', () => {
    const [head] = calendarEventsToBlocks([short], DAY1, 'UTC');
    const [tail] = calendarEventsToBlocks([short], DAY2, 'UTC');
    expect(head).toMatchObject({ startMin: 1430, durationMin: 30, dateIso: DAY1 });
    expect(tail).toMatchObject({ id: head.id, googleEventId: 'night', startMin: 0, durationMin: 20, dateIso: DAY2 });
  });

  it('splits by the active timezone day, not the UTC day', () => {
    const e = ev(`${DAY1}T21:50:00Z`, `${DAY1}T22:20:00Z`); // 23:50-00:20 in Cairo
    expect(calendarEventsToBlocks([e], DAY2, 'Africa/Cairo')[0]).toMatchObject({ startMin: 0, durationMin: 20 });
    expect(calendarEventsToBlocks([e], DAY2, 'UTC')).toEqual([]);
  });

  it('gives no tail for an event ending at midnight', () => {
    expect(calendarEventsToBlocks([ev(`${DAY1}T23:00:00Z`, `${DAY2}T00:00:00Z`)], DAY2, 'UTC')).toEqual([]);
  });

  it('excludes the tail from day-2 free windows', () => {
    const long = ev(`${DAY1}T23:00:00Z`, `${DAY2}T10:00:00Z`);
    expect(free([long], DAY2)[0].startMin).toBe(600);
    expect(free([long], DAY1).at(-1)!.endMin).toBe(1380);
    expect(free([long], '2026-12-07')[0].startMin).toBe(300);
  });

  it('moves a day-2 tail locally, never on Google, while the head still saves', async () => {
    const calendar = vi.fn(async () => ({ googleSynced: true, results: [] }));
    let starts: Record<string, number> = {};
    // The hook uses no React hooks, so it can be driven directly.
    const moves = useTimelineMoves({
      targetDate: DAY2, calendarConnected: true, setIsSyncingAutoPlace: () => {},
      setAutoPlacedBlockStarts: (v) => { starts = typeof v === 'function' ? v(starts) : v; }, setUnplacedLocalBlockIds: () => {},
      onExecuteCalendarActions: calendar, onExecuteTaskActions: vi.fn(),
    });
    const item = (dateIso: string) => {
      const [scheduleBlock] = calendarEventsToBlocks([short], dateIso, 'UTC');
      return { kind: 'event' as const, title: 'Night shift', durationMin: scheduleBlock.durationMin, scheduleBlock };
    };
    const slot = { startMin: 600, endMin: 620, time24: '10:00', windowLabel: '', scientificNoteAr: '' };
    const autoPlace = (dateIso: string) => {
      const entry = item(dateIso);
      const unplaced: DayTimelineUnplacedItem = {
        ...entry, id: entry.scheduleBlock.id, sourceId: entry.scheduleBlock.id, emoji: '📅',
        requestedStartMin: entry.scheduleBlock.startMin, conflictKind: 'calendar', conflictReasonAr: '', suggestedSlot: slot,
      };
      return moves.handleConfirmAutoPlace([unplaced]);
    };

    const key = `${DAY2}|gcal_primary_night`;
    await moves.handleCommitTimelineItemMove(item(DAY2), slot);
    expect(starts[key]).toBe(600);
    starts = {};
    await autoPlace(DAY2);
    expect(starts[key]).toBe(600);
    expect(calendar).not.toHaveBeenCalled();

    await moves.handleCommitTimelineItemMove(item(DAY1), slot);
    await autoPlace(DAY1);
    expect(calendar).toHaveBeenCalledTimes(2);
  });
});
