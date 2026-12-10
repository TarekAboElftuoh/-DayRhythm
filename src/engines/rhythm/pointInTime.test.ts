import { describe, it, expect } from 'vitest';
import { buildSystemBackgroundBlocks } from './timelineSystemBlocks';
import { collectCapsuleCandidates } from '../../app/capsuleCandidates';
import { formatDurationLabel } from '../../components/dashboard/DashboardShared';
import type { DailyRhythmPlan, MedicationItem } from '../../types/dayrhythm';
import { buildDayTimelineModel } from './timelineBuilder';
import * as day from './magnetFixtures.test-helpers';

const plan = {
  dayStartMin: 360,
  isFastingToday: false,
  hydrationSlots: [
    { cupIndex: 1, timeMinutes: 600, windowAr: 'w' },
    { cupIndex: 2, timeMinutes: 600, windowAr: 'w' },
  ],
} as unknown as DailyRhythmPlan;
const med = { id: 'm1', name: 'دواء', time24: '09:00', times24: ['09:00'] } as unknown as MedicationItem;

describe('water & medication are point-in-time', () => {
  const items = buildSystemBackgroundBlocks([], plan, [], [med], null);
  const pts = items.filter((i) => i.id.startsWith('water_') || i.id.startsWith('med_'));

  it('system blocks have 0 duration and endMin === startMin', () => {
    expect(pts.some((i) => i.id.startsWith('water_'))).toBe(true);
    expect(pts.some((i) => i.id.startsWith('med_'))).toBe(true);
    for (const b of pts) {
      expect(b.durationMin).toBe(0);
      expect(b.endMin).toBe(b.startMin);
    }
  });

  it('sort stays stable for equal start times', () => {
    const water = pts.filter((i) => i.id.startsWith('water_'));
    const sorted = [...water].sort((a, b) => a.startMin - b.startMin);
    expect(sorted.map((i) => i.id)).toEqual(['water_cup_1', 'water_cup_2']);
  });

  it('capsule candidates have durationSec 0', () => {
    const { candidates } = collectCapsuleCandidates({
      activeTimeZone: 'Africa/Cairo',
      nowSecOfDay: 0,
      todayCairoIso: '2026-01-01',
      travelState: { active: false } as never,
      liveBlocks: [],
      acknowledgedBlockIds: new Set(),
      sunlightSessions: [],
      lifeProfile: { adhanLeadMinutes: 0 } as never,
      hydrationHistory: [{ slots: [false, false] }] as never,
      dailyRhythmPlan: plan,
      prayers: [],
      medications: [med],
      googleTasks: [],
    });
    const w = candidates.find((c) => c.sourceKind === 'water');
    const m = candidates.find((c) => c.sourceKind === 'medication');
    expect(w?.durationSec).toBe(0);
    expect(m?.durationSec).toBe(0);
    expect(m?.endSec).toBe(m?.startSec);
  });
});

describe('formatDurationLabel', () => {
  it('0 → بدون مدة', () => {
    expect(formatDurationLabel(0)).toBe('بدون مدة');
  });
});

describe('timed DayTasks are point-in-time capsule candidates', () => {
  const run = (nowSecOfDay: number, completed = false) =>
    collectCapsuleCandidates({
      activeTimeZone: 'Africa/Cairo',
      nowSecOfDay,
      todayCairoIso: '2026-01-01',
      travelState: { active: false } as never,
      liveBlocks: [],
      acknowledgedBlockIds: new Set(),
      sunlightSessions: [],
      lifeProfile: { adhanLeadMinutes: 0 } as never,
      hydrationHistory: [],
      dailyRhythmPlan: plan,
      prayers: [],
      medications: [],
      googleTasks: [],
      dayTasks: [{ id: 'd1', title: 'مكالمة', emoji: '📞', startMin: 600, completed }],
    }).candidates.filter((c) => c.sourceKind === 'task');

  it('zero-duration candidate', () => {
    const [c] = run(0);
    expect(c.durationSec).toBe(0);
    expect(c.endSec).toBe(c.startSec);
    expect(c.targetSec).toBe(600 * 60);
    expect(c.isNow).toBe(false);
  });

  it('dropped once the time passes', () => {
    expect(run(600 * 60 - 1)).toHaveLength(1);
    expect(run(600 * 60)).toHaveLength(0);
  });

  it('excludes completed tasks', () => {
    expect(run(0, true)).toHaveLength(0);
  });
});

describe('point-in-time DayTasks on the timeline', () => {
  const build = (p: Parameters<typeof buildDayTimelineModel>[0]['dayTasks'], untimed: Parameters<typeof buildDayTimelineModel>[0]['untimedDayTasks'] = []) =>
    buildDayTimelineModel({ prayers: day.prayers, plan: day.plan, profile: day.profile, todayIso: day.ISO, weekday: 2, dayTasks: p, untimedDayTasks: untimed });

  it('placed with 0 duration and endMin === startMin', () => {
    const t = build([{ id: 'd1', title: 'مكالمة', startMin: 600, completed: false }]).placedBlocks.find((b) => b.dayTaskId === 'd1');
    expect(t).toMatchObject({ startMin: 600, endMin: 600, durationMin: 0 });
  });

  it('an untimed point task is suggested a 5-minute slot but keeps 0 stored', () => {
    const u = build([], [{ id: 'u1', title: 'x', requestedStartMin: 600 }]).unplacedBlocks.find((b) => b.dayTaskId === 'u1')!;
    expect(u.durationMin).toBe(0);
    expect(u.suggestedSlot).toMatchObject({ startMin: 600, endMin: 605 });
  });
});
