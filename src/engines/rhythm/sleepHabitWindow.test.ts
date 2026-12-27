import { describe, expect, it } from 'vitest';
import { ISO, linked, plan, prayers, profile } from './magnetFixtures.test-helpers';
import { sleepHabitWindow } from './sleepHabitWindow';
import { resolvePinnedSlots } from './habitPriority';
import { buildDayTimelineModel } from './timelineBuilder';

const nextIso = '2026-12-02';
const habit = linked('bed', 'sleep', 'before');
const at = (bed: number, durationMin = 15, times = prayers, tomorrowPrayers = prayers) => {
  const args = { todayIso: ISO, weekday: 2, profile, prayers: times, habits: [{ ...habit, durationMin }],
    plan: { ...plan, bedtimeMin: bed % 1440, bedtimeAbsMin: bed, tomorrowPrayers } };
  const slot = resolvePinnedSlots(args).get(habit.id)!;
  const grid = buildDayTimelineModel(args);
  expect(grid.unplacedBlocks.some((b) => b.habit?.id === habit.id)).toBe(Boolean(slot.blocked));
  if (!slot.blocked) expect(grid.placedBlocks.find((b) => b.habitId === habit.id)).toMatchObject({
    startMin: slot.startMin, endMin: slot.endMin, durationMin: slot.endMin - slot.startMin, occurrenceIso: slot.occurrenceIso,
  });
  return slot;
};

describe('before-sleep civil dates', () => {
  it.each([[1410, 1395, ISO], [1470, 1455, nextIso]] as const)('ends at bedtime %i', (bed, startMin, occurrenceIso) => {
    expect(at(bed)).toMatchObject({ startMin, endMin: bed, occurrenceIso, blocked: null });
  });

  it('keeps one recurrence across midnight, with two half-open date slices', () => {
    expect(sleepHabitWindow(ISO, 1450, 0, 20).slices).toEqual([
      { dateIso: ISO, startMin: 1430, endMin: 1440 }, { dateIso: nextIso, startMin: 0, endMin: 10 },
    ]);
    expect(at(1450, 20)).toMatchObject({ startMin: 1430, endMin: 1450, occurrenceIso: ISO, blocked: null });
  });

  it('uses tonight’s late Isha and the following civil date’s own Fajr window', () => {
    const late = prayers.map((p) => p.id === 'isha' ? { ...p, adhanMinutes: 1 } : p);
    expect(at(1470, 20, late)).toMatchObject({ startMin: 1465, endMin: 1470, blocked: null });
    const early = prayers.map((p) => p.id === 'fajr' ? { ...p, adhanMinutes: 25 } : p);
    expect(at(1470, 15, prayers, early).blocked).toMatchObject({ kind: 'prayer', labelAr: 'fajr' });
  });

  it.each([[8, 5], [5, 5], [4, 0]])('Isha leaves %i minutes before bed', (gap, length) => {
    const bed = 1190 + gap;
    const slot = at(bed, 30);
    if (length) expect(slot).toMatchObject({ startMin: bed - length, endMin: bed, blocked: null });
    else expect(slot.blocked).toMatchObject({ kind: 'prayer', labelAr: 'isha' });
  });

  it('keeps the Fajr edge visible where it takes priority over recovery rest', () => {
    const grid = buildDayTimelineModel({ todayIso: ISO, prayers, profile,
      plan: { ...plan, postFajrStartMin: 310, postFajrDurationMin: 30 }, habits: [linked('h', 'fajr', 'after')] });
    expect(grid.placedBlocks.find((b) => b.habitId === 'h')).toMatchObject({ startMin: 310, endMin: 325 });
    expect(grid.lockedBlocks.find((b) => b.kind === 'post_fajr_sleep')).toMatchObject({ startMin: 325, endMin: 340 });
  });
});
