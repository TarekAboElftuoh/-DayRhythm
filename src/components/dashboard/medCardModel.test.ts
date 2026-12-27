import { describe, expect, it } from 'vitest';
import type { MedDayContext } from '../../engines/rhythm/medDayContext';
import type { MedicationItem } from '../../types/dayrhythm';
import { buildMedRowModel, type MedDay } from './medCardModel';

const today = '2026-12-02';
const ctx: MedDayContext = {
  dateIso: today, isFastingToday: false, fajrMin: 300, maghribMin: 1050, suhoorMin: 240, iftarMin: 1080, isAsleepAt: () => false,
};
const days: MedDay[] = [
  { dateIso: '2026-12-01', shortAr: 'ث', isToday: false, ctx: { ...ctx, dateIso: '2026-12-01' } },
  { dateIso: today, shortAr: 'اليوم', isToday: true, ctx },
];

function med(overrides: Partial<MedicationItem> = {}): MedicationItem {
  return { id: 'a', name: 'Medicine', time24: '08:00', doseNote: '', takenDateKey: '', calendarEventId: '', ...overrides };
}

describe('buildMedRowModel', () => {
  const input = (m: MedicationItem, nowMin: number) => ({ med: m, days, fallbackCtx: ctx, nowMin });

  it('marks an untaken dose past its time as due, before it as upcoming', () => {
    expect(buildMedRowModel(input(med(), 500)).badgeState).toBe('due');
    expect(buildMedRowModel(input(med(), 400)).badgeState).toBe('upcoming');
  });

  it('marks fully taken day as taken and builds per-dose chips', () => {
    const m = med({ times24: ['08:00', '20:00'], takenDateKey: today, takenDosesToday: ['08:00'] });
    const row = buildMedRowModel(input(m, 500));
    expect(row.takenToday).toBe(false);
    expect(row.todayDoses.map((d) => [d.id, d.taken])).toEqual([['08:00', true], ['20:00', false]]);
    const done = buildMedRowModel(input({ ...m, takenDosesToday: ['08:00', '20:00'] }, 500));
    expect(done.takenToday).toBe(true);
    expect(done.badgeState).toBe('taken');
  });

  it('keeps colliding fasting times distinguishable by their original dose keys', () => {
    const medWithTimes = med({ times24: ['08:00', '14:00'], fastingPolicy: 'after-maghrib' });
    const fastingDays = [{ ...days[1], ctx: { ...ctx, isFastingToday: true } }];
    const row = buildMedRowModel({ ...input(medWithTimes, 1200), days: fastingDays });
    expect(row.todayDoses.map(d => d.id)).toEqual(['08:00', '14:00']);
    expect(row.todayDoses[0].timeLabel).toBe(row.todayDoses[1].timeLabel);
    expect(row.todayDoses[0].originalLabel).not.toBe(row.todayDoses[1].originalLabel);
    const skipped = buildMedRowModel({ ...input({ ...medWithTimes, fastingPolicy: 'skip' }, 1200), days: fastingDays });
    expect(skipped.todayDoses.every(d => d.skipped)).toBe(true);
  });

  it('exposes an explicit untimed dose key and no dose controls on off days', () => {
    expect(buildMedRowModel(input(med({ time24: '' }), 500)).todayDoses[0].id).toBe('day');
    expect(buildMedRowModel(input(med({ daysOfWeek: [1] }), 500)).todayDoses).toEqual([]);
  });

  it('maps week cells with off/pending/missed/skipped states', () => {
    const row = buildMedRowModel(input(med({ daysOfWeek: [3] }), 400));
    expect(row.weekCells.map((c) => c.state)).toEqual(['off', 'pending']);
    expect(row.weekCells[1]).toMatchObject({ dayLabel: 'اليوم', dayOfMonth: 2, isToday: true });
    expect(buildMedRowModel(input(med(), 400)).weekCells[0].state).toBe('missed');

    const manuallySkippedPast = med({ skippedDoseLog: { '2026-12-01': ['08:00'] } });
    expect(buildMedRowModel(input(manuallySkippedPast, 400)).weekCells[0].state).toBe('skipped');

    const fastingPastDays: MedDay[] = [
      { ...days[0], ctx: { ...ctx, dateIso: '2026-12-01', isFastingToday: true } },
      days[1],
    ];
    expect(
      buildMedRowModel({ ...input(med({ fastingPolicy: 'skip' }), 400), days: fastingPastDays }).weekCells[0].state
    ).toBe('off');
  });

  it('returns null stock when untracked and a stock row when tracked', () => {
    expect(buildMedRowModel(input(med(), 400)).stock).toBeNull();
    const row = buildMedRowModel(input(med({ remainingDoses: 10, totalDoses: 30 }), 400));
    expect(row.stock).toMatchObject({ remaining: 10, total: 30 });
  });

  it('LEAD-2: renders ledger-only doses as taken on daily card, week cells, and next-dose strip', () => {
    const partial = med({
      times24: ['08:00', '20:00'],
      doseLedger: {
        [`${today}|08:00`]: { dateKey: today, doseKey: '08:00', takenAtMs: Date.UTC(2026, 11, 2, 6, 5) },
      },
    });
    const partialRow = buildMedRowModel(input(partial, 510));
    expect(partialRow.takenToday).toBe(false);
    expect(partialRow.badgeState).toBe('upcoming');
    expect(partialRow.todayDoses.map((d) => [d.id, d.taken])).toEqual([['08:00', true], ['20:00', false]]);

    const single = med({
      time24: '08:00',
      doseLedger: {
        '2026-12-01|08:00': { dateKey: '2026-12-01', doseKey: '08:00', takenAtMs: Date.UTC(2026, 11, 1, 6, 0) },
        [`${today}|08:00`]: { dateKey: today, doseKey: '08:00', takenAtMs: Date.UTC(2026, 11, 2, 6, 0) },
      },
    });
    const singleRow = buildMedRowModel(input(single, 510));
    expect(singleRow.takenToday).toBe(true);
    expect(singleRow.badgeState).toBe('taken');
    expect(singleRow.todayDoses).toEqual([expect.objectContaining({ id: '08:00', taken: true })]);
    expect(singleRow.weekCells.map((c) => c.state)).toEqual(['taken', 'taken']);
  });
});
