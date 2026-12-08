import { describe, it, expect } from 'vitest';
import { buildCapsuleTimerState } from './buildCapsuleTimerState';
import { findNextScheduleBlock } from './capsuleCandidates';
import type { ScheduleBlock } from '../types/dayrhythm';

const TODAY = '2026-01-01';
const FAJR_END = 5 * 60 + 10;

const block = (id: string, startMin: number, extra: Partial<ScheduleBlock> = {}) =>
  ({ id, startMin, durationMin: 20, categoryAr: id, emojiPair: '📌', isAnchor: false, ...extra }) as ScheduleBlock;

const sunrise = block('sunlight_sunrise', 6 * 60, { isAnchor: true, categoryAr: 'أشعة الشروق' });
const habit = block('habit_h1', FAJR_END + 20, { categoryAr: 'أذكار الصباح' });

const base = {
  activeTimeZone: 'UTC',
  todayCairoIso: TODAY,
  travelState: { active: false } as never,
  acknowledgedBlockIds: new Set<string>(),
  sunlightSessions: [],
  lifeProfile: { adhanLeadMinutes: 0, lowEnergyDateKey: '' } as never,
  hydrationHistory: [],
  dailyRhythmPlan: { isFastingToday: false, hydrationSlots: [] } as never,
  prayers: [],
  medications: [],
  googleTasks: [],
  dayTasks: [],
};

describe('habits as schedule items', () => {
  it('post-Fajr habit before Sunrise wins calendarTrack', () => {
    const s = buildCapsuleTimerState({
      ...base,
      needsAuth: false,
      useOfflineDemo: false,
      capsuleNowMs: Date.UTC(2026, 0, 1, 5, 10, 0),
      liveBlocks: [sunrise],
      habitBlocks: [habit],
      nextActiveBlock: habit,
    });
    expect(s.calendarTrack?.title).toBe('أذكار الصباح');
    expect(s.taskTrack).toBeNull();
  });

  it('findNextScheduleBlock selects a habit ahead of a later sunrise', () => {
    const next = findNextScheduleBlock({
      ...base,
      liveBlocks: [sunrise, habit],
      nowSecOfDay: FAJR_END * 60,
      calmDay: false,
    });
    expect(next?.id).toBe('habit_h1');
  });
});
