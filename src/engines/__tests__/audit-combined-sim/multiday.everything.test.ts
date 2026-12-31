/** Three weeks with the extras on too: sun sessions, creative cards, drunk cups and a trip that ends on the way. */
import { describe, expect, it } from 'vitest';
import { DEFAULT_SUNLIGHT_SETTINGS, type CreativeActivityItem } from '../../../types/dayrhythm';
import { live, startWorld } from './multiday.run.test-helpers';

const hobby = (id: string, sessionMinutes: number): CreativeActivityItem => ({
  id, name: id, emoji: '🎨', cadence: 'weekly', goalCount: 4, weeklyGoalSessions: 4, sessionMinutes, loggedDates: [],
  scheduledTime24: '', calendarEventId: '', expiresOnDate: '',
} as CreativeActivityItem);

describe('three weeks with sun, hobbies, cups and a trip', () => {
  it.each([
    ['Cairo, a week in London over its clock change', 7, '2026-03-18', { city: 'london', from: 4, until: 13 }],
    ['Cairo, a week in New York in autumn', 8, '2026-10-22', { city: 'newYork', from: 3, until: 14 }],
  ] as const)('%s', (_name, seed, iso, trip) => {
    const world = { ...startWorld(seed, 'cairo', iso, {}), sun: { ...DEFAULT_SUNLIGHT_SETTINGS, enabled: true }, creative: [hobby('draw', 45), hobby('oud', 30)], cups: [] };
    const run = live(world, trip);
    expect(run.problems).toEqual([]);
    expect(run.rang).toBeGreaterThan(200);
  }, 30_000);
});
