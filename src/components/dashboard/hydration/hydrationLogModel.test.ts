import { describe, expect, it } from 'vitest';
import type { HydrationDayLog } from '../../../types/dayrhythm';
import { buildHydrationWeekSummary } from './hydrationLogModel';

const mkDay = (dateKey: string, labelAr: string, cupsLogged: number, targetCups: number): HydrationDayLog => ({
  dateKey,
  labelAr,
  cupsLogged,
  targetCups,
  slots: Array.from({ length: Math.max(cupsLogged, targetCups) }, (_, i) => i < cupsLogged),
});

describe('buildHydrationWeekSummary', () => {
  it('returns an empty summary when history is empty', () => {
    const res = buildHydrationWeekSummary([]);
    expect(res.days).toEqual([]);
    expect(res.averageCups).toBe(0);
    expect(res.streakDays).toBe(0);
  });

  it('classifies empty, partial, met, and exceeded days accurately and caps to last 7 days', () => {
    const history = [
      mkDay('2026-12-01', 'الثلاثاء', 8, 8), // dropped (8th day back)
      mkDay('2026-12-02', 'الأربعاء', 0, 8),
      mkDay('2026-12-03', 'الخميس', 5, 8),
      mkDay('2026-12-04', 'الجمعة', 8, 8),
      mkDay('2026-12-05', 'السبت', 10, 8),
      mkDay('2026-12-06', 'الأحد', 8, 8),
      mkDay('2026-12-07', 'الإثنين', 8, 8),
      mkDay('2026-12-08', 'الثلاثاء', 4, 8), // today in progress
    ];

    const summary = buildHydrationWeekSummary(history);
    expect(summary.totalDays).toBe(7);
    expect(summary.days.map((d) => d.tone)).toEqual([
      'empty', 'partial', 'met', 'exceeded', 'met', 'met', 'partial',
    ]);
    expect(summary.days[3].extraCups).toBe(2);
    expect(summary.days[6].isToday).toBe(true);
    expect(summary.days[6].shortLabelAr).toBe('اليوم');
    expect(summary.metDays).toBe(4);
    expect(summary.bestDayCups).toBe(10);
    // Streak counts consecutive met/exceeded days ending yesterday while today is still in progress.
    expect(summary.streakDays).toBe(4);
  });
});
