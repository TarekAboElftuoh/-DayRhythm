/** 30-day courses with missed, late, undone and skipped doses: stock, logs and spacing stay true. */
import { describe, expect, it } from 'vitest';
import { applyDose, applyRefill, toggleDay } from '../../../hooks/medications/doseMath';
import { doseEntriesOn, isDoseTakenOn, medDoseKeys } from '../../rhythm/medDayContext';
import { computeEarliestSafeDoseAtMs } from '../../rhythm/medicationSafety';
import { computeMedicationDaysLeft } from '../../rhythm/medicationSchedule';
import { addDaysIso } from '../../hydration/hydrationDays';
import type { MedicationItem } from '../../../types/dayrhythm';
import { seeded } from '../simulation/fixtures.test-helpers';

const START = '2026-04-10';
/** Intervals as the form saves them: clock times on one day. */
const COURSES: Record<string, string[]> = {
  q24h: ['09:00'],
  q12h: ['09:00', '21:00'],
  q8h: ['06:00', '14:00', '22:00'],
  q6h: ['00:00', '06:00', '12:00', '18:00'],
  q4h: ['00:05', '04:05', '08:05', '12:05', '16:05', '20:05'],
};
const med = (times24: string[], patch: Partial<MedicationItem> = {}) => ({
  id: 'm', name: 'm', time24: times24[0], times24, remainingDoses: 60, totalDoses: 60, takenDates: [], ...patch,
}) as unknown as MedicationItem;
const atMs = (iso: string, key: string, lateMin = 0) => Date.parse(`${iso}T${key}:00+02:00`) + lateMin * 60_000;

describe('medication course simulation', () => {
  for (const [name, times] of Object.entries(COURSES)) {
    it(`${name}: stock equals start plus refills minus doses taken for 30 days`, () => {
      const rnd = seeded(times.length * 7);
      let m = med(times);
      let expected = 60;
      for (let d = 0; d < 30; d++) {
        const dateIso = addDaysIso(START, d);
        const taken = new Set<string>();
        for (const doseKey of medDoseKeys(m)) {
          const base = { dateIso, todayIso: dateIso, doseKey, takenAtMs: atMs(dateIso, doseKey, Math.floor(rnd() * 90)) };
          const roll = rnd();
          if (roll < 0.15) continue;
          if (roll < 0.25) { m = applyDose(m, { ...base, action: 'skip' }); continue; }
          const charged = expected > 0;
          m = applyDose(m, { ...base, action: 'take' });
          expect(applyDose(m, { ...base, action: 'take' })).toBe(m);
          if (charged) expected--;
          taken.add(doseKey);
          if (roll > 0.9) {
            m = applyDose(m, { ...base, action: 'undo' });
            if (charged) expected++;
            taken.delete(doseKey);
          }
          expect(m.remainingDoses).toBe(expected);
        }
        expect(doseEntriesOn(m, dateIso).length).toBe(taken.size);
        for (const k of times) expect(isDoseTakenOn(m, dateIso, k)).toBe(taken.has(k));
        if (expected === 0) { m = applyRefill(m, 30, 'add'); expected = 30; }
      }
      expect(Object.keys(m.doseLog ?? {}).length).toBeLessThanOrEqual(31);
    });
  }

  it('days left predicts the day the box really runs out', () => {
    for (const times of Object.values(COURSES)) for (const days of [undefined, [1], [1, 4], [0, 1, 2, 3, 4]]) {
      const start = times.length * 10;
      const left = computeMedicationDaysLeft(start, times.length, days);
      let stock = start;
      let d = 0;
      for (; stock > 0; d++) {
        const wd = new Date(`${addDaysIso(START, d)}T00:00:00Z`).getUTCDay();
        if (!days || days.includes(wd)) stock -= times.length;
      }
      expect(Math.abs(left - d), `${times.length} a day on ${days}`).toBeLessThanOrEqual(7);
    }
  });

  it('filling in yesterday never moves today’s safe time', () => {
    const today = '2026-04-10';
    const m = applyDose(med(['08:00', '20:00'], { minimumDoseIntervalMinutes: 480 }),
      { dateIso: today, todayIso: today, doseKey: '08:00', action: 'take', takenAtMs: atMs(today, '08:00') });
    const filled = toggleDay(m, { dateIso: '2026-04-09', todayIso: today });
    expect(doseEntriesOn(filled, '2026-04-09')).toHaveLength(2);
    expect(computeEarliestSafeDoseAtMs({ med: filled })).toBe(atMs(today, '16:00'));
  });
});
