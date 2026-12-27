/**
 * L5: the Today list (resolveHabitsForDay) and the timeline (placeTimelineHabits, reached through
 * buildDayTimelineModel exactly as the app calls it) must give every habit the same time.
 */
import { describe, expect, it } from 'vitest';
import type { DynamicHabit } from '../../types/dayrhythm';
import { ISO, linked, plan, prayers, profile, sunSessions } from './magnetFixtures.test-helpers';
import { resolveHabitsForDay } from './resolveHabits';
import { buildDayTimelineModel } from './timelineBuilder';

const habit = (id: string, extra: Partial<DynamicHabit>): DynamicHabit => ({
  id, title: id, status: 'active', anchor: 'any-free-slot', durationMin: 15, completedDates: [], ...extra,
});

const fixed = habit('fixed', { anchor: 'after-asr', fixedTime24: '10:30' });
const magnet = { ...linked('magnet', 'dhuhr', 'after') };
const dragged = habit('dragged', {
  anchor: 'after-dhuhr',
  dailyOverrides: { [ISO]: { startMin: 16 * 60 + 30, anchor: 'after-asr' } },
});
const anchored = habit('anchored', { anchor: 'after-maghrib' });

function both(habits: DynamicHabit[]) {
  const input = { habits, prayers, plan, profile, todayIso: ISO, weekday: 2, sunSessions };
  const list = resolveHabitsForDay(input);
  const timeline = buildDayTimelineModel(input).placedBlocks;
  return habits.map((h) => ({
    id: h.id,
    list: list.find((r) => r.habit.id === h.id)?.slot?.startMin ?? null,
    timeline: timeline.find((p) => p.habitId === h.id)?.startMin ?? null,
  }));
}

describe('habit parity: Today list and timeline', () => {
  it.each([fixed, magnet, dragged, anchored])('$id habit resolves to one time', (h) => {
    const [r] = both([h]);
    expect(r.list).not.toBeNull();
    expect(r.timeline).toBe(r.list);
  });

  it('holds when all four share the day', () => {
    for (const r of both([anchored, dragged, magnet, fixed])) {
      expect(r.list).not.toBeNull();
      expect(r.timeline, r.id).toBe(r.list);
    }
  });

  it('moves a fixed after-wake time past Fajr the same way in both', () => {
    const [r] = both([habit('dawn', { anchor: 'after-wake', fixedTime24: '04:35' })]);
    expect(r.timeline).not.toBe(4 * 60 + 35);
    expect(r.list).toBe(r.timeline);
  });

  it('keeps the fixed and dragged times exactly', () => {
    expect(both([fixed, dragged]).map((r) => r.list)).toEqual([630, 990]);
  });
});
