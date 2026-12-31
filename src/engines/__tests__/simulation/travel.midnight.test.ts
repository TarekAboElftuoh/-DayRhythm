/** Travel pause with silence and shifts; then everything that crosses 23:55 -> 00:05. */
import { describe, expect, it } from 'vitest';
import { evaluateAudioSanctuary } from '../../audio/sanctuary';
import { planTodayDefer } from '../../rhythm/deferToday';
import { buildDayTimelineModel } from '../../rhythm/timelineBuilder';
import { buildLockedIntervalsAndBlocks, findLockedCollision } from '../../rhythm/timelineIntervals';
import { sleepNightOf } from '../../rhythm/sleepHabitWindow';
import { applyRollover } from '../../../components/dashboard/dayTaskModel';
import { recordHabitCompletion } from '../../rhythm/habitPause';
import { applyDose, confirmDateFor } from '../../../hooks/medications/doseMath';
import { startFocusPomodoro } from '../../focus/focusSession';
import { settleExpiredPomodoro } from '../../focus/pomodoroExpiry';
import type { MedicationItem, PomodoroState } from '../../../types/dayrhythm';
import { HABITS, MEDS } from './crowded.fixtures.test-helpers';
import { dayOf, task, TZ } from './fixtures.test-helpers';

const pause = { kind: 'travel' as const, startDate: '2026-03-02', endDate: '2026-03-05' };

describe('travel pause with silence and shifts', () => {
  const d = dayOf('2026-03-03', { habitPause: pause });

  it('keeps paused habits off the timeline and silence on', () => {
    const habitCount = (day: typeof d) => {
      const model = buildDayTimelineModel({
        prayers: day.prayers, plan: day.plan, profile: day.profile, habits: HABITS, todayIso: day.iso, timeZone: TZ,
      });
      return [...model.placedBlocks, ...model.unplacedBlocks].filter((p) => p.kind === 'habit').length;
    };
    expect(habitCount(dayOf(d.iso))).toBeGreaterThan(0);
    expect(habitCount(d)).toBe(0);
    const dhuhr = d.prayers.find((p) => p.id === 'dhuhr')!.adhanMinutes;
    expect(evaluateAudioSanctuary({
      nowMin: dhuhr + 1, prayers: d.prayers, bedtimeMin: d.plan.bedtimeMin, wakeMin: d.plan.wakeMin,
      night: sleepNightOf(d.plan), prayerProfile: d.profile, meetingActive: false, weekday: d.weekday,
    }).type).toBe('prayer');
  });

  it('never defers into a protected window, from 5 to 120 minutes', () => {
    const { collisionIntervals } = buildLockedIntervalsAndBlocks(d.prayers, d.plan, d.profile, d.weekday);
    for (let shift = 5; shift <= 120; shift += 5) {
      for (let startMin = 420; startMin < 1380; startMin += 35) {
        const slot = planTodayDefer({ startMin, durationMin: 25, deferMin: shift, tapMin: startMin, intervals: collisionIntervals });
        if (!slot) continue;
        expect(slot.startMin).toBeGreaterThanOrEqual(startMin + shift);
        expect(findLockedCollision(slot.startMin, slot.startMin + 25, collisionIntervals)).toBeNull();
      }
    }
  });
});

describe('23:55 to 00:05', () => {
  it('rolls open tasks once and keeps finished ones on their day', () => {
    const list = [task('open', { scheduledDate: '2026-03-02', scheduledTime: '23:55' }), task('done', { scheduledDate: '2026-03-02', completed: true })];
    const rolled = applyRollover(list, '2026-03-03');
    expect(rolled.map((t) => t.scheduledDate)).toEqual(['2026-03-03', '2026-03-02']);
    expect(applyRollover(rolled, '2026-03-03')).toBe(rolled);
  });

  it('files a late habit tick and a late dose under the day they belong to', () => {
    const habit = recordHabitCompletion(HABITS[0], '2026-03-02', '2026-03-03', true);
    expect(habit.completedDates).toEqual(['2026-03-02']);
    const med = { ...MEDS[0], time24: '23:55', times24: ['23:55'] } as MedicationItem;
    const dateIso = confirmDateFor(med, '23:55', '2026-03-03', 5);
    expect(dateIso).toBe('2026-03-02');
    const taken = applyDose(med, { dateIso, todayIso: '2026-03-03', doseKey: '23:55', action: 'take', takenAtMs: 1 });
    expect(taken.takenDates).toEqual(['2026-03-02']);
    expect(taken.remainingDoses).toBe(9);
  });

  it('finishes a focus session that spans midnight into its own block result', () => {
    const t0 = Date.parse('2026-03-02T21:40:00Z'); // 23:40 in Cairo
    const idle = { phase: 'focus', presetMinutes: 25, remainingSeconds: 1500, totalSeconds: 1500, isRunning: false, completedCycles: 0 } as PomodoroState;
    const running = startFocusPomodoro(idle, { title: 'x', plannedMinutes: 25, block: { blockId: 'b', dateKey: '2026-03-02' }, nowMs: t0 });
    const done = settleExpiredPomodoro(running, running.endsAtMs!, running.endsAtMs! + 1000);
    expect(done.writeBack?.block.dateKey).toBe('2026-03-02');
    expect(done.writeBack?.result.actualMinutes).toBe(25);
  });
});
