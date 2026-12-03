import { describe, it, expect } from 'vitest';
import type { DynamicHabit, GeoLocation, GoogleTaskItem, MedicationItem, ScheduleBlock, TravelState } from '../../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE, resolveHabitsForDay } from '../lifeRhythmEngine';
import { buildTomorrowTimeline } from '../rhythm/tomorrowTimeline';
import { applyTravelMatrix, computeCollisionFreeReflow } from './travelAndReflow';
import { buildTravelReset, filterTravelPausedHabits, isTravelActiveOn, resolveLocationOn } from './travelPause';
import { sanitizeTravelState } from '../../app/sanitizers';
import { DEFAULT_TRAVEL_STATE, migrateAppState } from '../../utils/schemaMigration';

const TZ = 'Africa/Cairo';
const home: GeoLocation = { id: 'home', nameAr: 'القاهرة', nameEn: 'Cairo', lat: 30.0444, lng: 31.2357, tzOffsetHours: 2, timeZone: TZ };
const away: GeoLocation = { ...home, id: 'away', lat: 31.2001, lng: 29.9187 };
const TOMORROW = '2026-12-04';

const trip = (patch: Partial<TravelState> = {}): TravelState => ({
  ...DEFAULT_TRAVEL_STATE, active: true, location: away, returnDate: '2026-12-06',
  deferredCategories: ['tasks'], deferredMedIds: ['m1'], deferredHabitIds: ['h1'], ...patch,
});
const habit = (id: string): DynamicHabit => ({
  id, title: id, durationMin: 15, anchor: 'any-free-slot', status: 'active', completedDates: [],
} as unknown as DynamicHabit);
const med = { id: 'm1', name: 'PausedMed', time24: '09:00', doseNote: '' } as unknown as MedicationItem;
const gtask = { id: 't1', title: 'PausedTask @ 09:00', due: `${TOMORROW}T00:00:00.000Z`, status: 'needsAction' } as GoogleTaskItem;

const tomorrow = (travelState: TravelState) =>
  buildTomorrowTimeline({
    tomorrowIso: TOMORROW, location: home, timeZone: TZ, profile: { ...DEFAULT_LIFE_PROFILE, workEnabled: false, fastingDays: [] },
    habits: [habit('h1'), habit('h2')], medications: [med], googleTasks: [gtask], travelState,
  });
const allTitles = (t: ReturnType<typeof tomorrow>) =>
  [...t.model.lockedBlocks.map((b) => b.titleAr), ...t.model.placedBlocks.map((b) => b.title), ...t.model.unplacedBlocks.map((b) => b.title)];

describe('tomorrow view during travel', () => {
  it('hides paused items while the trip still covers tomorrow', () => {
    const titles = allTitles(tomorrow(trip()));
    expect(titles).not.toContain('h1');
    expect(titles).not.toContain('PausedMed');
    expect(titles.join()).not.toContain('PausedTask');
    expect(titles).toContain('h2');
    expect(resolveLocationOn(trip(), home, TOMORROW)).toBe(away);
  });

  it('resumes everything and returns home when tomorrow is the return date or later', () => {
    for (const returnDate of [TOMORROW, '2026-12-01']) {
      const titles = allTitles(tomorrow(trip({ returnDate })));
      expect(titles).toContain('h1');
      expect(titles).toContain('PausedMed');
      expect(titles.join()).toContain('PausedTask');
      expect(resolveLocationOn(trip({ returnDate }), home, TOMORROW)).toBe(home);
    }
  });

  it('keeps an open-ended trip active', () => {
    expect(isTravelActiveOn(trip({ returnDate: undefined }), '2027-01-01')).toBe(true);
  });

  it('drops water cups when water is paused', () => {
    expect(tomorrow(trip({ deferredCategories: ['water'] })).plan.hydrationSlots).toEqual([]);
  });
});

describe('pausing habits', () => {
  const block = (id: string): ScheduleBlock => ({
    id, emojiPair: '📘', categoryAr: id, categoryEn: id, startMin: 600, durationMin: 20, minDurationMin: 5,
    isAnchor: false, travelGroup: 'C_PORTABLE', canShiftEvening: false, completed: false, deleted: false,
  });

  it('applyTravelMatrix and reflow postpone only paused habits', () => {
    const blocks = [block('habit_h1'), block('habit_h2')];
    expect(applyTravelMatrix(blocks, trip()).map((b) => b.reflowStatus)).toEqual(['postponed_travel', undefined]);
    const reflowed = computeCollisionFreeReflow(blocks, 500, {}, { travelState: trip() }).reflowedBlocks;
    expect(reflowed.find((b) => b.id === 'habit_h1')?.reflowStatus).toBe('postponed_travel');
    expect(reflowed.find((b) => b.id === 'habit_h2')?.reflowStatus).not.toBe('postponed_travel');
  });

  it('filters scheduling consumers without touching stored habits, until the trip ends', () => {
    const habits = [habit('h1'), habit('h2')];
    expect(filterTravelPausedHabits(habits, trip(), TOMORROW).map((h) => h.id)).toEqual(['h2']);
    expect(filterTravelPausedHabits(habits, trip(), '2026-12-06')).toBe(habits);
    expect(habits).toHaveLength(2);
  });

  it('marks a paused habit as not due', () => {
    const t = tomorrow(trip());
    const resolved = resolveHabitsForDay({
      habits: [habit('h1')], pausedHabitIds: new Set(['h1']), prayers: t.prayers, plan: t.plan,
      profile: DEFAULT_LIFE_PROFILE, todayIso: TOMORROW,
    });
    expect(resolved[0]).toMatchObject({ dueToday: false, slot: null });
  });

  it('survives persistence and is cleared on return', () => {
    expect(migrateAppState({ travelState: trip() }).travelState.deferredHabitIds).toEqual(['h1']);
    expect(sanitizeTravelState(trip()).deferredHabitIds).toEqual(['h1']);
    expect(buildTravelReset(trip(), home)).toMatchObject({ active: false, location: home, deferredHabitIds: [], returnDate: undefined });
  });
});
