import { describe, expect, it } from 'vitest';
import type { DynamicHabit, GeoLocation, HabitMagnet } from '../../types/dayrhythm';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../types/dayrhythm';
import { buildHabitAlarms } from '../../app/exactAlarms/calendarHabitAlarms';
import type { BuildExactAlarmsInput } from '../../app/exactAlarms/types';
import { resolveMagnetSlots } from './habitMagnet';
import { ISO, linked, plan, prayers, profile, sunSessions } from './magnetFixtures.test-helpers';
import { resolveHabitsForDay } from './resolveHabits';
import { buildDayTimelineModel } from './timelineBuilder';
import { buildTomorrowTimeline } from './tomorrowTimeline';

const PERIODS: HabitMagnet['period'][] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'sun-morning', 'sun-noon', 'sun-evening'];
const cases = PERIODS.flatMap((p) => (['before', 'after'] as const).map((e) => [p, e] as const));

/** What every screen and the alarm builder say about the same habits. */
function everywhere(habits: DynamicHabit[]) {
  const slots = resolveMagnetSlots({ habits, todayIso: ISO, weekday: 2, prayers, plan, profile, sunSessions });
  const model = buildDayTimelineModel({ habits, prayers, plan, profile, todayIso: ISO, weekday: 2, sunSessions });
  const resolved = resolveHabitsForDay({ habits, prayers, plan, profile, todayIso: ISO, weekday: 2, sunSessions });
  const alarms = buildHabitAlarms(
    {
      habits, resolvedHabits: resolved, todayCairoIso: ISO, prayers, dailyRhythmPlan: plan, lifeProfile: profile,
      sunlightSessions: sunSessions, lowEnergyActive: false,
    } as unknown as BuildExactAlarmsInput,
    { nowMs: 0, todayW: 2, snoozeMinutes: 5, msForMinuteToday: (m) => (m + 1) * 60_000, isSilencedAt: () => false }
  ).alarms;
  return habits.map((h) => {
    const alarm = alarms.find((a) => a.id.startsWith(`habit_${ISO}_${h.id}_`));
    return {
      slot: slots.get(h.id)!,
      alarm: alarm ? alarm.triggerAtMs / 60_000 - 1 : null,
      timeline: model.placedBlocks.find((p) => p.habitId === h.id)?.startMin ?? null,
      unplaced: model.unplacedBlocks.some((u) => u.sourceId === h.id),
      today: resolved.find((r) => r.habit.id === h.id)?.slot?.startMin ?? null,
    };
  });
}

const expectParity = (r: ReturnType<typeof everywhere>[number]) => {
  const at = r.slot.blocked ? null : r.slot.startMin;
  expect({ alarm: r.alarm, timeline: r.timeline, today: r.today, unplaced: r.unplaced })
    .toEqual({ alarm: at, timeline: at, today: at, unplaced: Boolean(r.slot.blocked) });
};

describe('magnet parity: alarm, timeline and Today list', () => {
  it.each(cases)('%s %s', (period, edge) => {
    expectParity(everywhere([linked('h', period, edge)])[0]);
  });

  it('covers both placed and blocked outcomes', () => {
    const blocked = cases.map(([p, e]) => Boolean(everywhere([linked('h', p, e)])[0].slot.blocked));
    expect(blocked).toContain(true);
    expect(blocked).toContain(false);
  });

  it('holds for a stack mixed with a flexible habit on the same anchor', () => {
    const flexible: DynamicHabit = { ...linked('z', 'dhuhr', 'after'), magnet: undefined, anchor: 'after-dhuhr' };
    const [z, x, y] = everywhere([flexible, linked('x', 'dhuhr', 'after'), linked('y', 'dhuhr', 'after')]);
    expectParity(x);
    expectParity(y);
    expect([x.timeline, y.timeline]).toEqual([740, 755]);
    // The flexible habit is saved first but gives way to the magnets everywhere it is shown.
    expect(z.timeline).toBe(770);
    expect(z.today).toBe(770);
  });

  it("Tomorrow places magnets from tomorrow's own prayers and plan", () => {
    const location: GeoLocation = { id: 'cairo', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.0444, lng: 31.2357, tzOffsetHours: 2, timeZone: 'Africa/Cairo' };
    const habits = [linked('p', 'dhuhr', 'after'), linked('s', 'sun-morning', 'after')];
    const t = buildTomorrowTimeline({
      tomorrowIso: '2026-12-04', location, timeZone: 'Africa/Cairo', habits,
      profile: { ...profile, workEnabled: false, fastingDays: [] }, sunSettings: DEFAULT_SUNLIGHT_SETTINGS,
    });
    const dhuhr = t.prayers.find((p) => p.id === 'dhuhr')!.adhanMinutes;
    const at = (id: string) => t.model.placedBlocks.find((p) => p.habitId === id)?.startMin;
    expect(at('p')).toBe(dhuhr + 50); // Friday
    expect(at('s')).toBeGreaterThan(t.prayers.find((p) => p.id === 'sunrise')!.adhanMinutes + 15);
  });
});
