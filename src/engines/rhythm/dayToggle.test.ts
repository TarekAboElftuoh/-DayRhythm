import { describe, expect, it } from 'vitest';
import { litDays, toggleDay } from './dayToggle';

describe('day toggle', () => {
  it('daily lights all seven; one tap turns a day off and saves weekly', () => {
    expect(litDays('daily', [])).toHaveLength(7);
    expect(toggleDay('daily', [], 5)).toEqual({ cadence: 'weekly', daysOfWeek: [0, 1, 2, 3, 4, 6] });
  });

  it('all seven on again is daily', () => {
    expect(toggleDay('weekly', [0, 1, 2, 3, 4, 6], 5)).toEqual({ cadence: 'daily', daysOfWeek: [] });
  });

  it('the last lit day stays lit', () => {
    expect(toggleDay('weekly', [3], 3)).toEqual({ cadence: 'weekly', daysOfWeek: [3] });
  });
});
