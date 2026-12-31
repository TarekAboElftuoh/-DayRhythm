/** Sleep silence follows the same two sleep slices the timeline draws, across midnight. */
import { describe, expect, it } from 'vitest';
import { evaluateAudioSanctuary } from '../../audio/sanctuary';
import { morningSleepStart, sleepNightOf } from '../../rhythm/sleepHabitWindow';
import { dayDawnMin } from '../../rhythm/dawnGuard';
import { addDaysIso } from '../../hydration/hydrationDays';
import { dayOf } from './fixtures.test-helpers';

const sleeping = (d: ReturnType<typeof dayOf>, nowMin: number) => evaluateAudioSanctuary({
  nowMin, prayers: [], bedtimeMin: d.plan.bedtimeMin, wakeMin: d.plan.wakeMin,
  todaySuhoorStartMin: d.plan.todaySuhoorStartMin, night: sleepNightOf(d.plan), prayerProfile: d.profile, meetingActive: false,
}).type === 'sleep';

describe('sleep silence across day boundaries', () => {
  it('stays silent until today’s wake on the eve of a fast', () => {
    // Sunday before a Monday fast: tonight's wake is Suhoor, this morning's is later.
    const d = dayOf('2026-03-01', { fastingDays: [1] });
    expect(dayDawnMin(d.plan)).toBeGreaterThan(d.plan.wakeMin);
    expect(sleeping(d, dayDawnMin(d.plan) - 1)).toBe(true);
    expect(sleeping(d, dayDawnMin(d.plan))).toBe(false);
  });

  it('matches the timeline slices for two weeks, weekends and fasts included', () => {
    for (let i = 0; i < 14; i++) {
      const d = dayOf(addDaysIso('2026-06-01', i), { fastingDays: [1, 4] });
      const start = morningSleepStart(d.plan);
      const dawn = dayDawnMin(d.plan);
      for (let min = 0; min < dawn + 60; min += 5) {
        const tonight = d.plan.bedtimeMin > d.plan.wakeMin && min >= d.plan.bedtimeMin;
        expect(sleeping(d, min), `${d.iso} ${min}`).toBe((min >= start && min < dawn) || tonight);
      }
    }
  });
});
