import { describe, expect, it } from 'vitest';
import type { LifeProfile } from '../../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE } from '../../rhythm/constants';
import { addDaysToIso, buildDayContext, eventBusyAround } from '../../rhythm/dayContext';
import { CAIRO, datesOf, LONDON } from './fixtures.test-helpers';

const base: LifeProfile = { ...DEFAULT_LIFE_PROFILE, currentTimeZone: 'Africa/Cairo', currentLat: 30.0444, currentLng: 31.2357 };
const lateShift: LifeProfile = { ...base, workEnabled: true, workDays: [1, 3], workStart24: '18:00', workEnd24: '03:00' };
const PROFILES: Array<[string, LifeProfile]> = [
  ['late shift twice a week', lateShift],
  ['late shift, weekly fasts and debt', { ...lateShift, fastingDays: [1, 4], sleepDebtMinutes: 120 }],
  ['evening shift', { ...base, workEnabled: true, workDays: [0, 2, 4], workStart24: '16:00', workEnd24: '01:00' }],
];

/** A 01:30-02:30 event every ninth night. */
const events = datesOf(2027).filter((_, i) => i % 9 === 0).map((iso) => ({
  id: iso, summary: 'late', start: `${iso}T01:30:00+02:00`, end: `${iso}T02:30:00+02:00`,
}));

describe('the morning plan knows the bedtime its own evening planned', () => {
  it.each(PROFILES)('%s: every morning of the winter, Ramadan included', (_, profile) => {
    const planOn = (iso: string) => buildDayContext({
      iso, location: CAIRO, timeZone: 'Africa/Cairo', profile,
      ...eventBusyAround(events as never, iso, 'Africa/Cairo'),
    }).plan;
    const bad: string[] = [];
    let evening = planOn('2027-01-01');
    for (const iso of datesOf(2027).slice(1, 100)) {
      const morning = planOn(iso);
      const seen = morning.previousBedtimeAbsMin;
      if (seen !== evening.bedtimeAbsMin) bad.push(`${iso} morning ${seen} evening ${evening.bedtimeAbsMin}`);
      evening = morning;
    }
    expect(bad.slice(0, 5)).toEqual([]);
  }, 60_000);

  it('the events really move bedtimes', () => {
    const bedOn = (iso: string, list: typeof events) => buildDayContext({
      iso, location: CAIRO, timeZone: 'Africa/Cairo', profile: base, ...eventBusyAround(list as never, iso, 'Africa/Cairo'),
    }).plan.bedtimeAbsMin;
    const moved = datesOf(2027).slice(0, 30).filter((iso) => bedOn(iso, events) !== bedOn(iso, []));
    expect(moved.length).toBeGreaterThan(0);
  }, 30_000);

  it('holds across the London clock change', () => {
    const profile = { ...lateShift, currentTimeZone: 'Europe/London' };
    const planOn = (iso: string) => buildDayContext({ iso, location: LONDON, timeZone: 'Europe/London', profile }).plan;
    for (let i = 20; i < 40; i += 1) {
      const iso = addDaysToIso('2027-03-01', i);
      expect([iso, planOn(iso).previousBedtimeAbsMin]).toEqual([iso, planOn(addDaysToIso(iso, -1)).bedtimeAbsMin]);
    }
  }, 60_000);
});
