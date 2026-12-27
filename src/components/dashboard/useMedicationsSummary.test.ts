import { describe, expect, it } from 'vitest';
import type { MedicationItem } from '../../types/dayrhythm';
import { computeMedAdherenceSummary, type MedDaySlot } from './useMedicationsSummary';

const TODAY = '2026-12-09';

function makeDays(dates: string[], isFastingToday = false): MedDaySlot[] {
  return dates.map((dateIso, idx) => ({
    dateIso,
    isToday: idx === dates.length - 1,
    ctx: {
      dateIso,
      isFastingToday,
      fajrMin: 4 * 60 + 45,
      maghribMin: 17 * 60 + 30,
      suhoorMin: 4 * 60 + 15,
      iftarMin: 17 * 60 + 30,
      isAsleepAt: () => false,
    },
  }));
}

function makeMed(overrides: Partial<MedicationItem> = {}): MedicationItem {
  return {
    id: 'med-1',
    name: 'Vitamin D',
    time24: '08:00',
    doseNote: '',
    takenDateKey: '',
    calendarEventId: '',
    ...overrides,
  };
}

const WEEK_DATES = [
  '2026-12-03',
  '2026-12-04',
  '2026-12-05',
  '2026-12-06',
  '2026-12-07',
  '2026-12-08',
  TODAY,
];

describe('computeMedAdherenceSummary', () => {
  it('returns 100% today when 2 single-dose meds are both taken today', () => {
    const meds: MedicationItem[] = [
      makeMed({ id: 'm1', time24: '08:00', doseLog: { [TODAY]: ['08:00'] } }),
      makeMed({ id: 'm2', time24: '20:00', doseLog: { [TODAY]: ['20:00'] } }),
    ];

    const summary = computeMedAdherenceSummary({
      medications: meds,
      last7CairoDays: makeDays(WEEK_DATES),
      todayCairoIso: TODAY,
    });

    expect(summary.todayTakenDoses).toBe(2);
    expect(summary.todayDueDoses).toBe(2);
    expect(summary.todayAdherencePct).toBe(100);
    expect(summary.adherencePct).toBe(100);
    expect(summary.weekAdherencePct).toBe(100);
  });

  it('tracks per-dose progress on multi-dose meds and 0/0 when empty', () => {
    const empty = computeMedAdherenceSummary({
      medications: [],
      last7CairoDays: makeDays(WEEK_DATES),
      todayCairoIso: TODAY,
    });
    expect(empty.todayTakenDoses).toBe(0);
    expect(empty.todayDueDoses).toBe(0);
    expect(empty.todayAdherencePct).toBe(0);

    const partial = computeMedAdherenceSummary({
      medications: [
        makeMed({
          id: 'm1',
          time24: '08:00',
          times24: ['08:00', '20:00'],
          doseLog: { [TODAY]: ['08:00'] },
        }),
      ],
      last7CairoDays: makeDays(WEEK_DATES),
      todayCairoIso: TODAY,
    });
    expect(partial.todayTakenDoses).toBe(1);
    expect(partial.todayDueDoses).toBe(2);
    expect(partial.todayAdherencePct).toBe(50);
  });

  it('excludes skipped fasting doses from todayDueDoses and todayTakenDoses', () => {
    const meds: MedicationItem[] = [
      makeMed({
        id: 'm1',
        time24: '12:00',
        times24: ['12:00', '20:00'],
        fastingPolicy: 'skip',
        doseLog: { [TODAY]: ['20:00'] },
      }),
    ];

    const summary = computeMedAdherenceSummary({
      medications: meds,
      last7CairoDays: makeDays(WEEK_DATES, true),
      todayCairoIso: TODAY,
    });

    expect(summary.todayDueDoses).toBe(1);
    expect(summary.todayTakenDoses).toBe(1);
    expect(summary.todayAdherencePct).toBe(100);
  });

  it('starts 7-day window at max(createdDate, earliest doseLog date)', () => {
    const meds: MedicationItem[] = [
      makeMed({
        id: 'm1',
        time24: '08:00',
        createdDate: '2026-12-08',
        doseLog: {
          '2026-12-07': ['08:00'],
          [TODAY]: ['08:00'],
        },
      }),
    ];

    const summary = computeMedAdherenceSummary({
      medications: meds,
      last7CairoDays: makeDays(WEEK_DATES),
      todayCairoIso: TODAY,
    });

    // Window starts at max('2026-12-08', '2026-12-07') = '2026-12-08':
    // Dec 8 missed, Dec 9 taken => 1/2 = 50%
    expect(summary.weekAdherencePct).toBe(50);
    expect(summary.missedPastSlots).toBe(1);
    expect(summary.todayAdherencePct).toBe(100);
  });
});
