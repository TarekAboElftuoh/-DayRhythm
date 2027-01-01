/** Owner decision: an event of 24 h or more is all-day on each day it covers, holds no slot, and still rings when it starts. */
import { describe, expect, it, vi } from 'vitest';

const clock = vi.hoisted(() => ({ now: 0 }));
vi.mock('../../trueClock', () => ({ trueNowMs: () => clock.now }));

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { checkDay, type DayInsightInput } from '../../../ai/insights/dayCheck';
import { buildExactAlarms } from '../../../app/buildExactAlarms';
import { input as alarmInput } from '../../../app/exactAlarmTestFixtures';
import { computeTomorrowAlert } from '../../../app/computeTomorrowAlert';
import { checkLiveBlockReminders } from '../../../app/reminderCheckers/blockTaskHabitCheckers';
import type { UseRemindersEffectParams } from '../../../app/reminderCheckers/types';
import { AllDayChips } from '../../../components/dashboard/AllDayChips';
import { selectNonRoutineUpcomingEvents } from '../../../components/dashboard/upcomingEvents';
import { calendarHardBlocks, calendarTailBlocks } from '../../sunlight/calendarHardBlocks';
import { calendarEventsToBlocks } from '../../rhythm/calendarEventBlocks';
import { isAllDayLike, isEventOnDate } from '../../rhythm/eventOnDate';
import { buildDayTimelineModel } from '../../rhythm/timelineBuilder';
import { zonedMinuteToEpochMs } from '../../rhythm/zonedAlarmTime';
import { dayOf, TZ } from '../simulation/fixtures.test-helpers';
import { eventOn } from './world.test-helpers';

const ISO = '2026-03-25';
const DAYS = ['2026-03-24', ISO, '2026-03-26', '2026-03-27', '2026-03-28'];
const trip = eventOn(ISO, TZ, 'trip', 600, 50 * 60); // 10:00 on the 25th to 12:00 on the 27th
const exact = eventOn(ISO, TZ, 'exact', 600, 1440);
const shorter = eventOn(ISO, TZ, 'shorter', 600, 1439);
const toMidnight = eventOn(ISO, TZ, 'mid', 0, 2 * 1440); // ends as the 27th begins
const on = (ev: typeof trip) => DAYS.filter((iso) => calendarEventsToBlocks([ev], iso, TZ).some((b) => b.isAllDay));
const startingToday = calendarEventsToBlocks([trip], ISO, TZ);

/** The morning check's clashes, with a meeting inside the long event. */
const clashes = (iso: string) => {
  const d = dayOf(iso);
  return checkDay({
    day: { dateIso: iso, timeZone: TZ, plan: d.plan, prayers: [], blocks: [], hydrationHistory: [] },
    profile: d.profile, calendarEvents: [trip, eventOn(iso, TZ, 'meet', 620, 20)], tasks: [], habits: [], medications: [],
  } as DayInsightInput, new Date(zonedMinuteToEpochMs(iso, 500, TZ))).conflicts;
};

describe('an event of a day or more', () => {
  it('is all-day on each day it covers, and only from 24 hours up', () => {
    expect(on(trip)).toEqual(['2026-03-25', '2026-03-26', '2026-03-27']);
    expect(on(exact)).toEqual(['2026-03-25', '2026-03-26']);
    expect(on(toMidnight)).toEqual(['2026-03-25', '2026-03-26']);
    expect(on(shorter)).toEqual([]);
    for (const ev of [trip, exact, toMidnight]) expect(DAYS.filter((iso) => isEventOnDate(ev, iso, TZ))).toEqual(on(ev));
    expect([trip, exact, shorter].map(isAllDayLike)).toEqual([true, true, false]);
  });

  it('holds no time slot on any of them', () => {
    for (const iso of on(trip)) {
      const d = dayOf(iso);
      const model = buildDayTimelineModel({
        prayers: d.prayers, plan: d.plan, profile: d.profile, todayIso: iso, weekday: d.weekday, timeZone: TZ, nowMin: 540,
        blocks: calendarEventsToBlocks([trip], iso, TZ), calendarEvents: [trip], untimedDayTasks: [{ id: 'u', title: 'u', durationMin: 30, requestedStartMin: 620 }],
      });
      expect(model.placedBlocks).toEqual([]);
      expect(model.unplacedBlocks.map((u) => [u.sourceId, u.suggestedSlot?.startMin]), iso).toEqual([['u', 620]]);
      expect([...calendarHardBlocks([trip], iso, TZ), ...calendarTailBlocks([trip], iso, TZ)]).toEqual([]);
      expect(clashes(iso).filter((c) => c.kind === 'overlap')).toEqual([]);
    }
  });

  const startMs = zonedMinuteToEpochMs(ISO, 600, TZ);
  const phone = (iso: string, blocks = calendarEventsToBlocks([trip], iso, TZ)) => buildExactAlarms(alarmInput({
    activeTimeZone: TZ, todayCairoIso: iso, liveBlocks: blocks, habits: [], sunlightSessions: [],
  })).filter((a) => a.id.startsWith('event_'));
  const pc = (iso: string, blocks = calendarEventsToBlocks([trip], iso, TZ)) => {
    const rung: number[] = [];
    checkLiveBlockReminders({
      travelState: { active: false }, liveBlocks: blocks, dailyRhythmPlan: dayOf(iso).plan, lowEnergyActive: false,
      acknowledgedBlockIdsRef: { current: new Set() }, firedReminderKeysRef: { current: new Set() }, triggerTaskAlert: () => true,
    } as unknown as UseRemindersEffectParams, { todayIso: iso, todayW: 3, canFireScheduled: (_k, min) => { rung.push(min); return false; } });
    return rung;
  };

  it('rings once, when it starts, on the phone and the PC', () => {
    clock.now = startMs - 3_600_000;
    expect(phone(ISO).map((a) => a.triggerAtMs)).toEqual([startMs]);
    expect(phone(ISO)[0].body).not.toContain('30 د');
    expect(pc(ISO)).toEqual([600]);
    clock.now = startMs + 12 * 3_600_000;
    for (const iso of ['2026-03-26', '2026-03-27']) expect([phone(iso), pc(iso)]).toEqual([[], []]);
  });

  it('a real all-day event still never rings', () => {
    clock.now = startMs - 6 * 3_600_000;
    const allDay = calendarEventsToBlocks([{ ...trip, start: ISO, end: '2026-03-27', isAllDay: true }], ISO, TZ);
    expect([phone(ISO, allDay), pc(ISO, allDay)]).toEqual([[], []]);
  });

  it('shows in Today, in the tomorrow alert and in the coming events until it ends', () => {
    expect(renderToStaticMarkup(createElement(AllDayChips, { items: startingToday.map((b) => ({ key: b.id, title: b.categoryAr })) }))).toContain('موعد trip · طوال اليوم');
    expect(renderToStaticMarkup(createElement(AllDayChips, { items: [] }))).toBe('');
    const flight = { ...trip, summary: 'سفر' };
    expect(computeTomorrowAlert([flight], '2026-03-27', 5, null, TZ)?.specialEvents[0].timeLabel).toBe('طوال اليوم');
    const upcoming = (iso: string, nowMs: number) => selectNonRoutineUpcomingEvents([flight], iso, nowMs,
      (s) => new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(new Date(s)), () => false).length;
    expect([upcoming('2026-03-27', startMs + 49 * 3_600_000), upcoming('2026-03-27', startMs + 51 * 3_600_000)]).toEqual([1, 0]);
  });
});
