import { describe, expect, it } from 'vitest';
import type { DayTask, GoogleCalendarEventItem } from '../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE, computeDailyRhythmPlan } from '../../engines/lifeRhythmEngine';
import { prayersForDay, profileLocationOf } from '../../engines/rhythm/dayContext';
import { prayerSpans } from '../../engines/prayer/prayerSpans';
import { sanitizePrayerDurations } from '../../engines/prayer/prayerWindows';
import { checkDay, type DayInsightInput } from './dayCheck';

const dateIso = '2027-06-20';
const timeZone = 'Africa/Cairo';
const profile = { ...DEFAULT_LIFE_PROFILE, workEnabled: false, currentTimeZone: timeZone };
const now = new Date(`${dateIso}T08:02:00+03:00`);

function input(): DayInsightInput {
  return {
    day: {
      dateIso, timeZone, prayers: [], blocks: [], hydrationHistory: [],
      plan: {
        ...computeDailyRhythmPlan(profile, [], { todayIso: dateIso, timeZone, todayWeekday: 0, tomorrowWeekday: 1 }),
        dayStartMin: 480, wakeMin: 480, bedtimeMin: 1260, bedtimeAbsMin: 1260, previousBedtimeAbsMin: 1260,
        isFastingToday: false, postFajrDurationMin: 0, qailulahStartMin: null,
      },
    },
    profile, calendarEvents: [], tasks: [], habits: [], medications: [],
  };
}

function event(id: string, start: string, end: string): GoogleCalendarEventItem {
  return { id, summary: id, start: `${dateIso}T${start}:00+03:00`, end: `${dateIso}T${end}:00+03:00`,
    description: '', location: '', htmlLink: '' };
}

function task(id: string, patch: Partial<DayTask> = {}): DayTask {
  return { id, title: id, completed: false, listId: 'inbox', priority: 'medium', subtasks: [],
    scheduledDate: dateIso, createdAt: 0, updatedAtMs: 0, ...patch };
}

describe('checkDay', () => {
  it('reports actual overlap across sources and leaves touching endpoints alone', () => {
    const state = input();
    state.calendarEvents = [event('meeting', '09:00', '10:00'), event('call', '10:00', '10:15')];
    state.tasks = [task('report', { scheduledTime: '09:45', durationMin: 15 }),
      task('review', { scheduledTime: '10:05', durationMin: 5, allowOverlap: true })];

    const result = checkDay(state, now);
    expect(result.conflicts).toMatchObject([
      { title: 'meeting', otherTitle: 'report', kind: 'overlap', startMin: 585, endMin: 600 },
    ]);
    expect(result.freeGaps.map(({ startMin, endMin }) => [startMin, endMin])).toEqual([[485, 540], [615, 1260]]);
  });

  it('uses the target date prayer guard and configured duration without changing either', () => {
    const state = input();
    state.profile = { ...profile, prayerDurations: { ...sanitizePrayerDurations(profile), maghrib: 30 } };
    const location = profileLocationOf(profile);
    const prayers = prayersForDay(location, dateIso, timeZone);
    const winter = prayersForDay(location, '2027-01-20', timeZone);
    const span = prayerSpans(prayers, state.profile, 0).find(({ id }) => id === 'maghrib')!;
    expect(span.end - span.adhan).toBe(30);
    const winterMaghrib = winter.find(({ id }) => id === 'maghrib')!;
    expect(span.adhan).not.toBe(winterMaghrib.adhanMinutes);
    const h = Math.floor((span.guardFrom - 2) / 60);
    const m = (span.guardFrom - 2) % 60;
    state.day.prayers = prayers;
    state.tasks = [task('meeting', { scheduledTime: `${h}:${String(m).padStart(2, '0')}`, durationMin: 5 })];
    const before = structuredClone({ prayers, profile: state.profile });

    const result = checkDay(state, now);
    expect(result.conflicts).toMatchObject([{ kind: 'prayer', title: 'meeting', startMin: span.guardFrom }]);
    expect(result.freeGaps.every((gap) => gap.endMin <= span.guardFrom || gap.startMin >= span.end)).toBe(true);
    expect({ prayers, profile: state.profile }).toEqual(before);
  });

  it('handles an empty day, an occupied day, and a calendar event spanning the date', () => {
    const state = input();
    expect(checkDay(state, now)).toMatchObject({
      conflicts: [], overdue: [], lowStock: [], freeGaps: [{ startMin: 485, endMin: 1260 }],
    });
    state.calendarEvents = [event('full', '08:00', '21:00')];
    expect(checkDay(state, now).freeGaps).toEqual([]);
    // 24 hours or more counts as all-day and holds no slot.
    state.calendarEvents = [{ ...event('long', '08:00', '21:00'), start: '2027-06-19T20:00:00+03:00', end: '2027-06-21T07:00:00+03:00' }];
    expect(checkDay(state, now).freeGaps).toHaveLength(1);
  });

  it('uses original deadlines across rollover and ignores done tasks and ended courses', () => {
    const state = input();
    state.tasks = [
      task('late', { dueDate: '2027-06-19', rolledOver: true }),
      task('done', { dueDate: '2027-06-19', completed: true }),
      task('today'),
    ];
    const med = { id: 'tracked', name: 'Tracked', time24: '09:00', doseNote: '', takenDateKey: '',
      calendarEventId: '', remainingDoses: 1 };
    state.medications = [
      med, { ...med, id: 'expired', courseEndDate: '2027-06-19', courseEndSource: 'user' },
      { ...med, id: 'untracked', remainingDoses: -1 },
    ];
    const result = checkDay(state, now);
    expect(result.overdue.map(({ id }) => id)).toEqual(['late']);
    expect(result.lowStock.map(({ id }) => id)).toEqual(['tracked']);
  });
});
