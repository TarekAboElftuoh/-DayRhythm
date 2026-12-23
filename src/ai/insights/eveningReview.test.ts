import { describe, expect, it } from 'vitest';
import type { DynamicHabit, MedicationItem, ResolvedHabitPlacement } from '../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE, computeDailyRhythmPlan } from '../../engines/lifeRhythmEngine';
import type { DayInsightInput } from './dayCheck';
import { reviewEvening } from './eveningReview';

const dateIso = '2027-06-20';
const timeZone = 'Africa/Cairo';
const profile = { ...DEFAULT_LIFE_PROFILE, currentTimeZone: timeZone };

function input(): DayInsightInput {
  return {
    day: {
      dateIso, timeZone, prayers: [], blocks: [], hydrationHistory: [],
      plan: {
        ...computeDailyRhythmPlan(profile, [], { todayIso: dateIso, timeZone, todayWeekday: 0, tomorrowWeekday: 1 }),
        activeTargetCups: 8,
      },
    },
    profile, calendarEvents: [], tasks: [], habits: [], medications: [],
  };
}

function medication(id: string, patch: Partial<MedicationItem>): MedicationItem {
  return { id, name: id, time24: '', doseNote: '', takenDateKey: '', calendarEventId: '', ...patch };
}

function habit(id: string, dueToday: boolean, completedToday: boolean): ResolvedHabitPlacement {
  return {
    habit: { id } as DynamicHabit, dueToday, completedToday, slot: null, isFallbackSlot: false,
    isFlexibleUnplaced: false,
  };
}

describe('reviewEvening', () => {
  it('summarizes the selected day with dated water, dose, habit, and focus records', () => {
    const state = input();
    const focus = { sessionId: 'session', actualMinutes: 24, outcome: 'partial' as const,
      completedAtMs: Date.parse(`${dateIso}T00:15:00+03:00`) };
    state.profile = {
      ...profile, focusBlockResults: {
        block: focus, duplicate: focus,
        previous: { ...focus, sessionId: 'previous', completedAtMs: Date.parse('2027-06-19T22:00:00+03:00') },
      },
    };
    state.day.hydrationHistory = [
      { dateKey: '2027-06-19', cupsLogged: 2, targetCups: 5, labelAr: '', slots: [] },
      { dateKey: dateIso, cupsLogged: 6, targetCups: 7, labelAr: '', slots: [] },
    ];
    state.habits = [habit('done', true, true), habit('open', true, false), habit('paused', false, false)];
    state.medications = [
      medication('timed', {
        times24: ['08:00', '14:00', '20:00'], doseLog: { [dateIso]: ['08:00~'] },
        skippedDoseLog: { [dateIso]: ['14:00'] }, remainingDoses: 1,
        doseLedger: { x: { dateKey: dateIso, doseKey: '08:00', takenAtMs: 1 } },
      }),
      medication('untimed', { takenDates: [dateIso] }),
      medication('not due', { daysOfWeek: [1] }),
    ];
    state.tasks = [{
      id: 'overdue', title: 'Overdue', completed: false, listId: 'inbox', priority: 'medium', subtasks: [],
      dueDate: '2027-06-19', createdAt: 0, updatedAtMs: 0,
    }];

    const result = reviewEvening(state);
    expect(result).toMatchObject({
      dateIso, water: { logged: 6, target: 7 }, doses: { taken: 2, scheduled: 3 },
      habits: { completed: 1, due: 2 }, focus: { minutes: 24, sessions: 1 },
    });
    expect(result.suggestions).toHaveLength(3);
  });

  it('returns zero activity for an empty day and uses the current water target', () => {
    const result = reviewEvening(input());
    expect(result).toMatchObject({
      water: { logged: 0, target: 8 }, doses: { taken: 0, scheduled: 0 },
      habits: { completed: 0, due: 0 }, focus: { minutes: 0, sessions: 0 },
    });
    expect(result.suggestions).toHaveLength(1);
  });

  it('includes the latest standalone focus session and counts a linked result only once', () => {
    const state = input();
    const end = Date.parse(`${dateIso}T19:00:00+03:00`);
    state.day.runtime = {
      pomodoro: {
        phase: 'focus', presetMinutes: 25, remainingSeconds: 0, totalSeconds: 1500, isRunning: false,
        completedCycles: 1, focusSession: {
          id: 'standalone', title: 'Focus', plannedMinutes: 25, elapsedMinutes: 25, phase: 'finished',
          startedAtMs: end - 1500_000, endsAtMs: end, updatedAtMs: end, outcome: 'completed',
        },
      },
    };
    expect(reviewEvening(state).focus).toEqual({ minutes: 25, sessions: 1 });
    state.profile = {
      ...profile,
      focusBlockResults: {
        linked: { sessionId: 'standalone', actualMinutes: 25, completedAtMs: end, outcome: 'completed' },
      },
    };
    expect(reviewEvening(state).focus).toEqual({ minutes: 25, sessions: 1 });
  });
});
