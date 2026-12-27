import { describe, expect, it } from 'vitest';
import type { DynamicHabit } from '../../types/dayrhythm';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../../types/dayrhythm';
import { buildHabitAlarms } from '../../app/exactAlarms/calendarHabitAlarms';
import type { BuildExactAlarmsInput } from '../../app/exactAlarms/types';
import { computeDailySunlightSessions, type ComputedSunlightSession } from '../sunlightEngine';
import { gateSunSessions } from './anchorMatrix';
import { resolvePinnedSlots } from './habitPriority';
import { ISO, linked, plan, prayers, profile } from './magnetFixtures.test-helpers';
import { resolveHabitsForDay } from './resolveHabits';
import { buildDayTimelineModel } from './timelineBuilder';

const on = computeDailySunlightSessions(prayers, null, DEFAULT_SUNLIGHT_SETTINGS);
const open = { enabled: true, deferredByTravel: false, quietDay: false };
const CASES: Array<[string, ComputedSunlightSession[]]> = [
  ['cloudy', gateSunSessions(on.map((s) => ({ ...s, isCloudBlocked: true })), open)],
  ['disabled', gateSunSessions(on.map((s) => ({ ...s, enabled: false })), { ...open, enabled: false })],
  ['quiet day', gateSunSessions(on, { ...open, quietDay: true })],
  ['travel paused', gateSunSessions(on, { ...open, deferredByTravel: true })],
];

function everywhere(h: DynamicHabit, sunSessions: ComputedSunlightSession[]) {
  const args = { habits: [h], prayers, plan, profile, todayIso: ISO, weekday: 2, sunSessions };
  const resolved = resolveHabitsForDay(args);
  const alarms = buildHabitAlarms(
    { habits: [h], resolvedHabits: resolved, todayCairoIso: ISO, prayers, dailyRhythmPlan: plan, lifeProfile: profile, sunlightSessions: sunSessions, lowEnergyActive: false } as unknown as BuildExactAlarmsInput,
    { nowMs: 0, todayW: 2, snoozeMinutes: 5, msForMinuteToday: (m) => (m + 1) * 60_000, isSilencedAt: () => false }
  ).alarms;
  const model = buildDayTimelineModel(args);
  return {
    pinned: resolvePinnedSlots(args).get(h.id),
    listed: resolved[0].slot,
    placed: model.placedBlocks.filter((p) => p.habitId === h.id).length,
    unplaced: model.unplacedBlocks.find((u) => u.sourceId === h.id),
    alarms: alarms.length,
  };
}

describe('sun-linked habits on a day without sun', () => {
  const h = linked('s', 'sun-morning', 'after');

  it('is placed and rings when the sun is on', () => {
    const r = everywhere(h, gateSunSessions(on, open));
    expect(r).toMatchObject({ placed: 1, alarms: 1 });
  });

  it.each(CASES)('%s: unplaced with a reason, no alarm', (_name, sessions) => {
    const r = everywhere(h, sessions);
    expect(r).toMatchObject({ listed: null, placed: 0, alarms: 0 });
    expect(r.pinned?.blocked).toMatchObject({ kind: 'anchor_unavailable', reasonAr: expect.any(String) });
    expect(r.unplaced?.conflictReasonAr).toBe(r.pinned?.blocked?.reasonAr);
  });
});
