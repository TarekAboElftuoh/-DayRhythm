import { describe, it, expect } from 'vitest';
import { buildCapsuleTimerState } from './buildCapsuleTimerState';
import { collectCapsuleCandidates, findNextScheduleBlock } from './capsuleCandidates';
import type { ScheduleBlock } from '../types/dayrhythm';

const TODAY = '2026-01-01';

const block = (id: string, startMin: number, extra: Partial<ScheduleBlock> = {}) =>
  ({ id, startMin, durationMin: 30, categoryAr: id, emojiPair: '📌', isAnchor: false, ...extra }) as ScheduleBlock;

const args = (calmKey: string) => ({
  activeTimeZone: 'Africa/Cairo',
  nowSecOfDay: 0,
  todayCairoIso: TODAY,
  travelState: { active: false } as never,
  liveBlocks: [
    block('flex', 600),
    block('sunlight_morning', 610, { isAnchor: true }),
    block('anchor', 620, { isAnchor: true }),
    block('gcal', 630, { source: 'google_calendar' }),
    block('prayer', 640, { source: 'prayer' }),
  ],
  acknowledgedBlockIds: new Set<string>(),
  sunlightSessions: [],
  lifeProfile: { adhanLeadMinutes: 0, lowEnergyDateKey: calmKey } as never,
  hydrationHistory: [{ slots: [true, false, false] }] as never,
  dailyRhythmPlan: {
    isFastingToday: false,
    hydrationSlots: [
      { cupIndex: 1, timeMinutes: 500 },
      { cupIndex: 2, timeMinutes: 510 },
      { cupIndex: 3, timeMinutes: 520 },
    ],
  } as never,
  prayers: [],
  medications: [{ id: 'm1', name: 'دواء', time24: '09:00', times24: ['09:00'] }] as never,
  googleTasks: [
    { id: 'g1', title: 'مهمة جوجل', status: 'needsAction', due: `${TODAY}T00:00:00.000Z` },
  ] as never,
  dayTasks: [{ id: 'd1', title: 'مكالمة', emoji: '📞', startMin: 600, completed: false }],
  untimedDayTasks: [{ id: 'u1', title: 'بدون وقت', requestedStartMin: null }],
  habitBlocks: [block('habit_h1', 600)],
});

const titles = (calmKey: string) => collectCapsuleCandidates(args(calmKey)).candidates.map((c) => c.title);

describe('Calm Day capsule filtering', () => {
  it('keeps only prayers, anchors, Google events, medication and thinned water', () => {
    const res = collectCapsuleCandidates(args(TODAY));
    expect(res.calmDay).toBe(true);
    expect(res.untimedTaskFallback).toBeNull();
    expect(res.candidates.map((c) => c.title).sort()).toEqual(
      ['anchor', 'gcal', 'prayer', 'دواء', 'كوب ماء 3'].sort()
    );
  });

  it('filters nothing when Calm Day belongs to another date', () => {
    const res = collectCapsuleCandidates(args('2025-12-31'));
    expect(res.calmDay).toBe(false);
    expect(res.untimedTaskFallback?.id).toBe('u1');
    expect(titles('2025-12-31')).toEqual(
      expect.arrayContaining(['habit_h1', 'flex', 'sunlight_morning', 'مكالمة', 'كوب ماء 2'])
    );
  });
});

describe('Calm Day capsule state', () => {
  const state = (calmKey: string) =>
    buildCapsuleTimerState({
      ...args(calmKey),
      needsAuth: false,
      useOfflineDemo: false,
      capsuleNowMs: Date.UTC(2026, 0, 1, 10, 0, 0),
      liveBlocks: [],
      hydrationHistory: [],
      medications: [],
      googleTasks: [],
      dayTasks: [],
      untimedDayTasks: [],
      habitBlocks: [],
      nextActiveBlock: block('flex', 0, { isAllDay: true }),
    });

  it('shows the calm idle state, not a suppressed block or "all done"', () => {
    const s = state(TODAY);
    expect(s.title).toBe('يوم هادئ');
    expect(s.sourceKind).toBe('none');
    expect(s.calendarTrack).toBeNull();
  });

  it('keeps the normal all-day fallback outside Calm Day', () => {
    expect(state('').title).not.toBe('يوم هادئ');
    expect(state('').sourceKind).toBe('calendar');
  });

  it('falls back to untimedDayTasks when no active block or all-day block exists', () => {
    const s = buildCapsuleTimerState({
      ...args(''),
      needsAuth: false,
      useOfflineDemo: false,
      capsuleNowMs: Date.UTC(2026, 0, 1, 10, 0, 0),
      liveBlocks: [],
      hydrationHistory: [],
      medications: [],
      dayTasks: [],
      habitBlocks: [],
      nextActiveBlock: null,
    });
    expect(s.sourceKind).toBe('task');
    expect(s.title).toBe('بدون وقت');
  });
});

describe('Calm Day Android schedule line', () => {
  const next = (calmDay: boolean) =>
    findNextScheduleBlock({ ...args(TODAY), calmDay })?.id;

  it('skips suppressed blocks only on Calm Day', () => {
    expect(next(true)).toBe('anchor');
    expect(next(false)).toBe('flex');
  });
});
