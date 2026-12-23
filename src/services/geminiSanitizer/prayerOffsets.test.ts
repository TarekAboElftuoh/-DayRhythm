import { describe, expect, it } from 'vitest';
import { applyHabitActions } from '../../app/applyHabitActions';
import { ISO, plan, prayers, profile } from '../../engines/rhythm/magnetFixtures.test-helpers';
import { resolveHabitsForDay } from '../../engines/rhythm/resolveHabits';
import { sanitizeDynamicHabit } from '../../firebase/sanitizeHabit';
import type { HabitActionProposal } from '../../types/dayrhythm';
import { extractPendingProposalFromFunctionCalls } from './proposalExtractor';
import { validateGeminiScheduleProposal } from './validateScheduleProposal';

const day = {
  todayIso: ISO, plan, timeZone: 'Africa/Cairo',
  prayers: prayers.map(p => p.id === 'asr' ? { ...p, adhanMinutes: 878 } : p),
  lifeProfile: { ...profile, prayerDurations: { ...profile.prayerDurations!, asr: 25 } },
};
const habit: HabitActionProposal = {
  operation: 'add', title: 'قراءة', anchor: 'after-asr', anchorOffsetMin: 10, durationMin: 10,
};

function schedule(action: HabitActionProposal) {
  const proposal = extractPendingProposalFromFunctionCalls([
    { name: 'propose_habit_actions', args: { habitActions: [action] } },
  ], { guardContext: day });
  const result = applyHabitActions([], proposal?.habitActions ?? [], ISO);
  expect(result.refused).toEqual([]);
  expect(result.next).toHaveLength(1);
  const saved = sanitizeDynamicHabit(result.next[0]);
  return resolveHabitsForDay({ ...day, profile: day.lifeProfile, habits: [saved] })[0];
}

describe('Asr 14:38–15:03', () => {
  it('leaves 15:03–15:13 free after proposal, execution and reload', () => {
    const placed = schedule(habit);
    expect(placed.slot).toMatchObject({ startMin: 913, endMin: 923, time24: '15:13' });
    expect(placed.habit.magnet).toEqual({ period: 'asr', edge: 'after', offsetMin: 10 });
  });

  it('ends ten minutes before Maghrib at 18:00, including the lead guard', () => {
    expect(schedule({ ...habit, anchor: 'pre-maghrib', anchorOffsetMin: -10 }).slot)
      .toMatchObject({ startMin: 1060, endMin: 1070 });
  });

  it('keeps the requested event time through Gemini extraction', () => {
    const event = { operation: 'create', title: 'موعد', dateIso: ISO, startTime24: '15:13', durationMinutes: 10 };
    const proposal = extractPendingProposalFromFunctionCalls([
      { name: 'propose_calendar_actions', args: { actions: [event] } },
    ], { guardContext: day });
    expect(proposal?.actions).toEqual([event]);
  });

  it('rejects contradictory offsets and keeps prayer controls locked', () => {
    for (const patch of [{ fixedTime24: '15:15' }, { anchorOffsetMin: NaN }, { prayerSilenceMinutes: 0 }]) {
      const result = applyHabitActions([], [{ ...habit, ...patch }], ISO);
      expect(result.next).toEqual([]);
      expect(result.refused).toHaveLength(1);
    }
  });

  it.each([[12, 913], [100, 963]])('snaps and bounds the gap %i without rounding Asr', (anchorOffsetMin, start) => {
    expect(schedule({ ...habit, anchorOffsetMin }).slot?.startMin).toBe(start);
  });

  it.each([
    ['14:37', 0, true], ['14:38', 0, false],
    ['15:13', 10, true], ['15:03', 10, true], ['15:02', 10, false],
    ['14:38', 10, false], ['14:33', 5, true], ['14:33', 6, false],
  ] as const)('validates an event at %s for %i minutes', (startTime24, durationMinutes, allowed) => {
    const result = validateGeminiScheduleProposal({
      status: 'pending', summaryAr: 'موعد',
      actions: [{ operation: 'create', title: 'موعد', dateIso: ISO, startTime24, durationMinutes }],
    }, day);
    expect(result.allowed).toBe(allowed);
    expect(result.violations.map(v => v.kind)).toEqual(allowed ? [] : ['prayer']);
    if (allowed) expect(result.filteredProposal?.actions[0]).toMatchObject({ startTime24, durationMinutes });
  });
});
