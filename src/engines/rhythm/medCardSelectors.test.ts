import { describe, expect, it } from 'vitest';
import type { MedicationItem } from '../../types/dayrhythm';
import { estimateCourseEnd, rowSubtitle, selectNextDoses, stockGauge, weekCells } from './medCardSelectors';
import { resolveMedicationDosesForDay } from './medicationSchedule';

const today = '2026-12-02';
const day = {
  dateIso: today,
  isFastingToday: false,
  fajrMin: 300,
  maghribMin: 1050,
};
const fastingDay = { ...day, isFastingToday: true, iftarMin: 1080 };

function medication(overrides: Partial<MedicationItem> = {}): MedicationItem {
  return {
    id: 'a',
    name: 'Medicine',
    time24: '08:00',
    doseNote: '',
    takenDateKey: '',
    calendarEventId: '',
    ...overrides,
  };
}

describe('selectNextDoses', () => {
  it('keeps the dose at the 15-minute cutoff, then advances to the next time', () => {
    const med = medication({ times24: ['12:00', '08:00'] });
    expect(selectNextDoses([med], day, 495)).toEqual([
      { id: 'a', name: 'Medicine', doseTime24: '08:00', timeLabel: '08:00 ص', isFastingMoved: false },
    ]);
    expect(selectNextDoses([med], day, 496).map((dose) => dose.doseTime24)).toEqual(['12:00']);
  });

  it('falls back to the earliest outstanding dose when all doses are overdue', () => {
    const med = medication({ times24: ['12:00', '08:00'] });
    expect(selectNextDoses([med], day, 800).map((dose) => dose.doseTime24)).toEqual(['08:00']);
  });

  it('returns all untaken doses at the chosen minute in input order', () => {
    const meds = [
      medication({ id: 'b', time24: '8:00' }),
      medication({ id: 'c', time24: '09:00' }),
      medication({ id: 'd', takenDateKey: today }),
      medication(),
    ];
    expect(selectNextDoses(meds, day, 480).map((dose) => dose.id)).toEqual(['b', 'a']);
  });

  it('groups fasting moves with timed ties and retains the original log key', () => {
    const shifted = medication({ time24: '12:00', fastingPolicy: 'after-maghrib' });
    const fixed = medication({ id: 'b', time24: '18:00' });
    expect(selectNextDoses([shifted, fixed], fastingDay, 1000)).toEqual([
      { id: 'a', name: 'Medicine', doseTime24: '12:00', timeLabel: '06:00 م', isFastingMoved: true },
      { id: 'b', name: 'Medicine', doseTime24: '18:00', timeLabel: '06:00 م', isFastingMoved: false },
    ]);
  });

  it('omits completed, inactive and fasting-skipped doses', () => {
    const meds = [
      medication({ takenDateKey: today }),
      medication({ daysOfWeek: [1] }),
      medication({ fastingPolicy: 'skip' }),
    ];
    expect(selectNextDoses([], day, 480)).toEqual([]);
    expect(selectNextDoses(meds, fastingDay, 480)).toEqual([]);
  });

  it('preserves a flexible quick action after timed candidates fall outside the cutoff', () => {
    const flexible = medication({ id: 'flexible', time24: '' });
    expect(selectNextDoses([flexible, medication()], day, 495).map((dose) => dose.id)).toEqual(['a']);
    expect(selectNextDoses([flexible, medication()], day, 496)).toEqual([
      { id: 'flexible', name: 'Medicine', isFastingMoved: false },
    ]);
  });
});

describe('stockGauge', () => {
  it('treats the sentinel and legacy missing stock as untracked', () => {
    const untracked = { remaining: -1, total: -1, ratio: 0, tone: 'untracked', isLow: false };
    expect(stockGauge(medication({ remainingDoses: -1 }))).toEqual(untracked);
    expect(stockGauge(medication())).toEqual(untracked);
  });

  it('reports fine stock and caps the fill after a refill', () => {
    expect(stockGauge(medication({ remainingDoses: 12, totalDoses: 24 }))).toEqual({
      remaining: 12, total: 24, ratio: 0.5, tone: 'aqua', isLow: false,
    });
    expect(stockGauge(medication({ remainingDoses: 28, totalDoses: 24 })).ratio).toBe(1);
  });

  it('turns amber at the configured lead time, factoring dose count and weekdays', () => {
    const med = medication({
      remainingDoses: 4, totalDoses: 16, times24: ['08:00', '20:00'],
      daysOfWeek: [1, 2, 3, 4, 5], refillAlertDays: 3,
    });
    expect(stockGauge(med)).toEqual({ remaining: 4, total: 16, ratio: 0.25, tone: 'amber', isLow: true });
    expect(stockGauge({ ...med, refillAlertDays: 2 }).tone).toBe('aqua');
  });

  it('marks empty stock rose', () => {
    expect(stockGauge(medication({ remainingDoses: 0, totalDoses: 16 }))).toEqual({
      remaining: 0, total: 16, ratio: 0, tone: 'rose', isLow: true,
    });
  });
});

describe('weekCells', () => {
  it('returns seven chronological cells ending today across month rollover', () => {
    const med = medication({
      daysOfWeek: [1, 3, 5, 6],
      createdDate: '2026-11-29',
      times24: ['08:00', '20:00'],
      doseLog: { '2026-11-30': ['08:00~'] },
    });
    expect(weekCells(med, today)).toEqual([
      { dateIso: '2026-11-26', label: 'خ', status: 'rest' },
      { dateIso: '2026-11-27', label: 'ج', status: 'rest' },
      { dateIso: '2026-11-28', label: 'س', status: 'rest' },
      { dateIso: '2026-11-29', label: 'ح', status: 'rest' },
      { dateIso: '2026-11-30', label: 'ن', status: 'missed' },
      { dateIso: '2026-12-01', label: 'ث', status: 'rest' },
      { dateIso: today, label: 'اليوم', status: 'pending' },
    ]);
    expect(weekCells({ ...med, takenDates: ['2026-11-30'] }, today)[4].status).toBe('missed');
    expect(weekCells({ ...med, doseLog: {}, takenDates: ['2026-11-30'] }, today)[4].status).toBe('taken');
  });
});

describe('rowSubtitle', () => {
  it('formats one effective dose time, fasting marker and weekdays in Arabic', () => {
    const med = medication({ time24: '12:00', fastingPolicy: 'after-maghrib', daysOfWeek: [1, 5] });
    expect(rowSubtitle(med, resolveMedicationDosesForDay(med, fastingDay))).toBe('06:00 م · صيام · إثنين، جمعة');
  });

  it('uses the planned dose count for multiple times and labels a skipped single dose', () => {
    const med = medication({ times24: ['08:00', '20:00'], fastingPolicy: 'skip' });
    const single = medication({ fastingPolicy: 'skip' });
    expect(rowSubtitle(med, resolveMedicationDosesForDay(med, fastingDay))).toBe('2 جرعات');
    expect(rowSubtitle(single, resolveMedicationDosesForDay(single, fastingDay))).toBe('متخطى (صيام)');
  });
});

describe('estimateCourseEnd', () => {
  it('uses the inclusive day count and weekly dose rate across year rollover', () => {
    expect(estimateCourseEnd('4', 2, [1, 3], '2026-12-30')).toBe('2027-01-05');
    expect(estimateCourseEnd('1', 2, [], today)).toBe(today);
    expect(estimateCourseEnd('-1', 2, [], today)).toBe('');
  });
});
