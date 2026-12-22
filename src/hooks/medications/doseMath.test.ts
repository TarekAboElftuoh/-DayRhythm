import { describe, expect, it } from 'vitest';
import { sanitizeMedicationItem } from '../../firebase/medSanitizers';
import { getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { addDaysIso } from '../../engines/schedule/travelPause';
import {
  doseEntriesOn, isDoseTakenOn, isMedActiveOn, medDateFromAlert, medDateOfSignal, realCourseEnd, skippedDoseKeys,
} from '../../engines/rhythm/medDayContext';
import { isInDismissScope } from '../../services/cloudState/alarms';
import { shouldCloseActive } from '../../app/alertMatch';
import { completeAlertItem, type CompleteAlertDeps } from '../../app/completeAlertItem';
import { buildSystemBackgroundBlocks } from '../../engines/rhythm/timelineSystemBlocks';
import type { DailyRhythmPlan, MedicationItem, TravelState } from '../../types/dayrhythm';
import {
  applyDose, applyRefill, confirmDateFor, isDayComplete, lastTakenDoseKey, mergeCourseEnd, pickDoseKey, toggleDay,
} from './doseMath';

const TODAY = getDateIsoInTimeZone('Africa/Cairo');
const YESTERDAY = addDaysIso(TODAY, -1);
const med = (over: Partial<MedicationItem> = {}): MedicationItem => ({
  id: 'm', name: 'دواء', time24: '08:00', times24: ['08:00', '20:00'], doseNote: '', takenDateKey: '', calendarEventId: '',
  remainingDoses: 10, totalDoses: 30, ...over,
});
const take = (m: MedicationItem, doseKey: string, dateIso = TODAY, skippedKeys?: string[]) =>
  applyDose(m, { dateIso, todayIso: TODAY, doseKey, action: 'take', skippedKeys });
const undo = (m: MedicationItem, doseKey: string, dateIso = TODAY) =>
  applyDose(m, { dateIso, todayIso: TODAY, doseKey, action: 'undo' });

describe('applyDose: one dose at a time', () => {
  it('logs only that dose, and keeps the legacy fields readable', () => {
    const one = take(med(), '08:00');
    expect(one).toMatchObject({ remainingDoses: 9, takenDateKey: TODAY, takenDosesToday: ['08:00'], takenDates: [] });
    expect(isDoseTakenOn(one, TODAY, '20:00')).toBe(false);
    const both = take(one, '20:00');
    expect(both).toMatchObject({ remainingDoses: 8, takenDates: [TODAY] });
    expect(undo(both, '08:00')).toMatchObject({ remainingDoses: 9, takenDates: [], takenDosesToday: ['20:00'] });
  });

  it('a repeated take or undo changes nothing (fast double tap)', () => {
    const one = take(med(), '08:00');
    expect(take(one, '08:00')).toBe(one);
    expect(undo(med(), '08:00').remainingDoses).toBe(10);
  });

  it('undo after taking at zero stock refunds nothing', () => {
    const zero = take(med({ remainingDoses: 0 }), '08:00');
    expect(zero.remainingDoses).toBe(0);
    expect(isDoseTakenOn(zero, TODAY, '08:00')).toBe(true);
    expect(undo(zero, '08:00').remainingDoses).toBe(0);
    // The marker survives saving and loading.
    expect(undo(sanitizeMedicationItem(zero), '08:00').remainingDoses).toBe(0);
  });

  it('a dose taken before stock was tracked refunds nothing later', () => {
    const untracked = take(med({ remainingDoses: -1 }), '08:00');
    expect(undo({ ...untracked, remainingDoses: 5 }, '08:00').remainingDoses).toBe(5);
  });

  it('refunds above the old pack total after a refill', () => {
    const m = take(med({ remainingDoses: 31, totalDoses: 30 }), '08:00');
    expect(undo(applyRefill(m, 30, 'add'), '08:00').remainingDoses).toBe(61);
  });

  it('a medication with no time or one time is a single dose', () => {
    for (const times24 of [[], ['08:00']]) {
      const m = take(med({ times24, time24: times24[0] ?? '' }), '');
      expect(m.remainingDoses).toBe(9);
      expect(m.takenDates).toEqual([TODAY]);
      expect(undo(m, '')).toMatchObject({ remainingDoses: 10, takenDateKey: '' });
    }
  });

  it('fasting-skip doses are never logged or charged, and the day still completes', () => {
    const m = med({ times24: ['13:00', '21:00'], fastingPolicy: 'skip' });
    const skipped = skippedDoseKeys(m, { isFastingToday: true, fajrMin: 270, maghribMin: 1080 });
    expect(skipped).toEqual(['13:00']);
    expect(take(m, '13:00', TODAY, skipped)).toBe(m);
    const done = take(m, '21:00', TODAY, skipped);
    expect(done).toMatchObject({ remainingDoses: 9, takenDates: [TODAY] });
    expect(isDayComplete(done, TODAY, skipped)).toBe(true);
  });
});

describe('history days', () => {
  it('a partial day is completed by one tap, then cleared with the exact refund', () => {
    const partial = take(med(), '08:00', YESTERDAY);
    const full = toggleDay(partial, { dateIso: YESTERDAY, todayIso: TODAY });
    expect(full).toMatchObject({ remainingDoses: 8, takenDates: [YESTERDAY] });
    expect(toggleDay(full, { dateIso: YESTERDAY, todayIso: TODAY })).toMatchObject({ remainingDoses: 10, takenDates: [] });
  });

  it('logging yesterday does not touch today', () => {
    const m = take(take(med(), '08:00'), '20:00', YESTERDAY);
    expect(m).toMatchObject({ takenDateKey: TODAY, takenDosesToday: ['08:00'] });
    expect(doseEntriesOn(m, YESTERDAY)).toEqual(['20:00']);
  });

  it('a fully skipped fasting day removes no pills', () => {
    const m = med({ times24: ['13:00'], fastingPolicy: 'skip' });
    expect(toggleDay(m, { dateIso: YESTERDAY, todayIso: TODAY, skippedKeys: ['13:00'] })).toBe(m);
  });

  it('a fully manually-skipped past day clears its skips on first tap without charging stock, then takes on second', () => {
    const skipped = med({ times24: ['08:00'], time24: '08:00', skippedDoseLog: { [YESTERDAY]: ['08:00'] } });
    const cleared = toggleDay(skipped, { dateIso: YESTERDAY, todayIso: TODAY, skippedKeys: ['08:00'] });
    expect(cleared).toMatchObject({ skippedDoseLog: {}, remainingDoses: 10 });
    const taken = toggleDay(cleared, { dateIso: YESTERDAY, todayIso: TODAY, skippedKeys: [] });
    expect(taken).toMatchObject({ remainingDoses: 9, takenDates: [YESTERDAY] });
  });

  it('keeps 31 days and drops day 32', () => {
    const doseLog = { [addDaysIso(TODAY, -30)]: ['08:00'], [addDaysIso(TODAY, -31)]: ['08:00'] };
    expect(Object.keys(sanitizeMedicationItem(med({ doseLog })).doseLog ?? {})).toEqual([addDaysIso(TODAY, -30)]);
    expect(Object.keys(take(med({ doseLog }), '08:00').doseLog ?? {})).toEqual([addDaysIso(TODAY, -30), TODAY]);
  });
});

describe('sanitizer', () => {
  it('rebuilds the log from an older app version, without turning a partial day into a full one', () => {
    const m = sanitizeMedicationItem(med({ takenDateKey: TODAY, takenDosesToday: ['08:00'], takenDates: [YESTERDAY] }));
    expect(m.doseLog).toEqual({ [YESTERDAY]: ['08:00', '20:00'], [TODAY]: ['08:00'] });
    expect(m.takenDates).toEqual([YESTERDAY]);
  });

  it('keeps the new fields and drops bad ones', () => {
    expect(sanitizeMedicationItem(med({ packSize: 20, courseEndDate: '2030-01-01', courseEndSource: 'gemini', createdDate: TODAY })))
      .toMatchObject({ packSize: 20, courseEndSource: 'gemini', createdDate: TODAY });
    const bad = sanitizeMedicationItem({ ...med(), doseLog: { x: ['08:00'], [TODAY]: ['nope'] }, createdDate: 'x' });
    expect(bad.doseLog).toEqual({});
    expect(bad).not.toHaveProperty('packSize');
    expect(bad).not.toHaveProperty('createdDate');
  });
});

describe('refill and course end', () => {
  it('adds to the leftover pills without growing the pack', () => {
    expect(applyRefill(med({ remainingDoses: 4, packSize: 30 }), 30, 'add')).toMatchObject({ remainingDoses: 34, packSize: 30 });
    expect(applyRefill(med({ remainingDoses: 4, packSize: 30 }), 60, 'add')).toMatchObject({ remainingDoses: 64, packSize: 30, totalDoses: 30 });
    expect(applyRefill(med({ remainingDoses: 4 }), 12, 'set').remainingDoses).toBe(12);
    expect(applyRefill(med({ remainingDoses: -1 }), 20, 'add')).toMatchObject({ remainingDoses: 20, packSize: 20 });
  });

  it('ignores an unsourced date on tracked stock only', () => {
    expect(realCourseEnd(med({ courseEndDate: '2020-01-01' }))).toBe('');
    expect(realCourseEnd(med({ courseEndDate: '2020-01-01', remainingDoses: -1 }))).toBe('2020-01-01');
    expect(realCourseEnd(med({ courseEndDate: '2020-01-01', courseEndSource: 'user' }))).toBe('2020-01-01');
  });

  it.each(['user', 'gemini'] as const)('a blank edit never erases a %s course end', (courseEndSource) => {
    const m = med({ courseEndDate: '2030-01-01', courseEndSource });
    expect(mergeCourseEnd(m, '', 'gemini')).toEqual({ courseEndDate: '2030-01-01', courseEndSource });
    expect(mergeCourseEnd(m, undefined, 'gemini')).toEqual({ courseEndDate: '2030-01-01', courseEndSource });
  });

  it('drops an old stock guess on edit, so emptying the stock cannot revive it', () => {
    expect(mergeCourseEnd(med({ courseEndDate: '2020-01-01' }), undefined, 'gemini').courseEndDate).toBe('');
  });
});

describe('isMedActiveOn', () => {
  it('applies days, course end, created date and travel pause', () => {
    const fri = '2026-11-27';
    expect(isMedActiveOn(med({ daysOfWeek: [5] }), fri)).toBe(true);
    expect(isMedActiveOn(med({ daysOfWeek: [6] }), fri)).toBe(false);
    expect(isMedActiveOn(med({ courseEndDate: '2026-11-26', courseEndSource: 'gemini' }), fri)).toBe(false);
    expect(isMedActiveOn(med({ courseEndDate: fri, courseEndSource: 'gemini' }), fri)).toBe(true);
    expect(isMedActiveOn(med({ createdDate: '2026-11-28' }), fri)).toBe(false);
    const travel = { active: true, returnDate: '2026-11-28', deferredMedIds: ['m'] } as unknown as TravelState;
    expect(isMedActiveOn(med(), fri, travel)).toBe(false);
    expect(isMedActiveOn(med(), '2026-11-28', travel)).toBe(true);
  });

  it('drives the timeline rows', () => {
    const plan = { dayStartMin: 180, hydrationSlots: [] } as unknown as DailyRhythmPlan;
    const rows = (over: Partial<MedicationItem>) =>
      buildSystemBackgroundBlocks([], plan, [], [med(over)], 5, [], { dateIso: '2026-11-27' }).filter((b) => b.med).length;
    expect(rows({ courseEndDate: '2026-11-26', courseEndSource: 'user' })).toBe(0);
    expect(rows({ courseEndDate: '2026-11-26' })).toBe(2);
    expect(rows({ daysOfWeek: [1] })).toBe(0);
  });
});

describe('which dose, which day', () => {
  it('a tap with no dose means the latest due one, else the next one', () => {
    expect(pickDoseKey(med(), TODAY, 9 * 60)).toBe('08:00');
    expect(pickDoseKey(med(), TODAY, 21 * 60)).toBe('20:00');
    expect(pickDoseKey(med(), TODAY, 5 * 60)).toBe('08:00');
    expect(pickDoseKey(take(take(med(), '08:00'), '20:00'), TODAY, 21 * 60)).toBeUndefined();
    expect(lastTakenDoseKey(take(med(), '08:00'), TODAY)).toBe('08:00');
  });

  it('reads the day from the alarm', () => {
    expect(medDateFromAlert({ occurrenceKey: 'med_m_2026-11-27_1380' })).toBe('2026-11-27');
    expect(medDateFromAlert({ occurrenceKey: 'med_m_x_0800_2026-11-27_255' })).toBe('2026-11-27');
    expect(medDateFromAlert({ alarmId: 'med_2026-11-27_m_23:00' })).toBe('2026-11-27');
    expect(medDateFromAlert({ occurrenceKey: 'water_5_2026-11-27_600' })).toBeUndefined();
    expect(medDateOfSignal(undefined, { dateIso: '2026-11-27' })).toBe('2026-11-27');
  });

  it('23:00 confirmed at 00:15 without a date still logs to yesterday; a Suhoor shift does not', () => {
    const late = med({ time24: '23:00', times24: ['23:00'] });
    expect(confirmDateFor(late, undefined, TODAY, 15)).toBe(YESTERDAY);
    expect(confirmDateFor(late, undefined, TODAY, 23 * 60 + 5)).toBe(TODAY);
    expect(confirmDateFor(med({ times24: ['17:00'] }), '17:00', TODAY, 4 * 60 + 20)).toBe(TODAY);
  });

  it('the alert card passes its own day on', () => {
    const calls: unknown[][] = [];
    const deps = { confirmMedication: (...a: unknown[]) => void calls.push(a) } as unknown as CompleteAlertDeps;
    completeAlertItem({ id: 'x', medicationId: 'm', medicationDoseTime24: '23:00', occurrenceKey: 'med_m_2026-11-27_1380' } as never, deps);
    expect(calls).toEqual([['m', '23:00', '2026-11-27']]);
  });
});

describe('dismissing one dose', () => {
  it('cloud: only that medication and dose', () => {
    const scope = { medicationId: 'm', doseTime24: '08:00' };
    expect(isInDismissScope({ medicationId: 'm', doseTime24: '08:00' }, scope)).toBe(true);
    expect(isInDismissScope({ medicationId: 'm', doseTime24: '20:00' }, scope)).toBe(false);
    expect(isInDismissScope({ medicationId: 'other' }, scope)).toBe(false);
    expect(isInDismissScope({}, scope)).toBe(false);
    expect(isInDismissScope({ medicationId: 'm' }, { skipMedications: true })).toBe(false);
    expect(isInDismissScope({ medicationId: 'm' })).toBe(true);
  });

  it('card: a sibling dose of the same medication stays open', () => {
    const active = { id: 'a', createdAtMs: 0, occurrenceKey: 'k', medicationId: 'm', medicationDoseTime24: '20:00' };
    expect(shouldCloseActive(active, { alertId: 'm', doseTime24: '08:00' })).toBe(false);
    expect(shouldCloseActive(active, { alertId: 'm', doseTime24: '20:00' })).toBe(true);
  });
});
