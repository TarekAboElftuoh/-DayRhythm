/** Water plan over months, seasons, bodies and cup sizes: safe pace, awake only, honest totals. */
import { describe, expect, it } from 'vitest';
import { computeScientificHydration, wrap1440 } from '../../rhythm/constants';
import { addDaysIso } from '../../hydration/hydrationDays';
import type { LifeProfile } from '../../../types/dayrhythm';
import { dayOf } from '../simulation/fixtures.test-helpers';

const BODIES: Partial<LifeProfile>[] = [
  {},
  { weightKg: 30, heightCm: 120, cupSizeMl: 100 },
  { weightKg: 250, heightCm: 230, cupSizeMl: 330 },
  { cupSizeMl: 1000 },
  { dailyWaterTargetMl: 1000, cupSizeMl: 1000 },
  { dailyWaterTargetMl: 8000, cupSizeMl: 100 },
  { dailyWaterTargetMl: 8000, cupSizeMl: 500 },
  { dailyWaterTargetMl: 10_000 },
  { dailyWaterTargetMl: 0 },
  { cupSizeMl: 50 },
  { cupSizeMl: 2000 },
];
const PATTERNS: Partial<LifeProfile>[] = [{}, { fastingDays: [1, 4] }, { bedtime24: '01:30' }, { sleepTargetMinutes: 180 }, { sleepTargetMinutes: 720 }];
const STARTS = ['2026-02-10', '2026-04-20', '2026-06-15', '2026-10-25', '2026-12-20'];

function* days() {
  for (const start of STARTS) for (let i = 0; i < 30; i += 3) yield addDaysIso(start, i);
}

describe('water plan simulation', () => {
  for (const [p, pattern] of PATTERNS.entries()) {
    it(`pattern ${p}: every cup is awake, ordered, paced and outside a fast`, () => {
      for (const iso of days()) for (const body of BODIES) {
        const { plan, prayers } = dayOf(iso, { ...body, ...pattern });
        const at = JSON.stringify({ iso, body, pattern, slots: plan.hydrationSlots.map((s) => s.timeMinutes), bed: plan.bedtimeMin, wake: plan.dayStartMin });
        const slots = plan.hydrationSlots;
        const bed = plan.bedtimeMin < 720 ? plan.bedtimeMin + 1440 : plan.bedtimeMin;
        const fajr = prayers.find((x) => x.id === 'fajr')!.adhanMinutes;
        const maghrib = prayers.find((x) => x.id === 'maghrib')!.adhanMinutes;
        slots.forEach((s, i) => {
          expect(s.cupIndex, at).toBe(i + 1);
          expect(Number.isInteger(s.timeMinutes) && s.timeMinutes >= 0 && s.timeMinutes < 1440, at).toBe(true);
          expect(s.timeMinutes, at).toBeLessThanOrEqual(bed - 60);
          if (plan.isFastingToday) expect(s.timeMinutes < fajr || s.timeMinutes >= maghrib, at).toBe(true);
          if (i === 0) return;
          const gap = s.timeMinutes - slots[i - 1].timeMinutes;
          expect(gap, at).toBeGreaterThanOrEqual(5);
          // Healthy kidneys clear 0.8 to 1 L an hour.
          expect((plan.cupSizeMl * 60) / gap, at).toBeLessThanOrEqual(800);
        });
        expect(slots.length + (plan.hydrationCapDeficitCups ?? 0), at)
          .toBe(plan.isFastingToday ? plan.fastingTargetCups : plan.normalTargetCups);
        expect(plan.activeTargetMl, at).toBe(slots.length * plan.cupSizeMl);
        expect(wrap1440(plan.dayStartMin), at).toBeGreaterThanOrEqual(0);
      }
    });
  }

  it('the target stays within one cup of the request at every reachable cup size', () => {
    const { profile } = dayOf('2026-03-02');
    const off: string[] = [];
    for (const cupSizeMl of [100, 150, 200, 250, 330, 500, 750, 1000]) {
      for (let ml = 1000; ml <= 8000; ml += 250) {
        const h = computeScientificHydration({ ...profile, cupSizeMl, dailyWaterTargetMl: ml }, false);
        if (Math.abs(h.activeTargetMl - ml) > h.cupMl / 2) off.push(`${cupSizeMl}/${ml}->${h.activeTargetMl}`);
      }
    }
    expect(off).toEqual([]);
  });

  it('broken body numbers never reach the cup count', () => {
    const { profile } = dayOf('2026-03-02');
    for (const bad of [NaN, undefined, 0, -5, Infinity]) {
      for (const key of ['weightKg', 'heightCm', 'cupSizeMl', 'dailyWaterTargetMl'] as const) {
        const h = computeScientificHydration({ ...profile, [key]: bad } as LifeProfile, false);
        expect(Number.isFinite(h.activeTargetCups) && h.activeTargetCups >= 2, `${key}=${bad}`).toBe(true);
        expect(Number.isFinite(h.activeTargetMl), `${key}=${bad}`).toBe(true);
      }
    }
  });
});
