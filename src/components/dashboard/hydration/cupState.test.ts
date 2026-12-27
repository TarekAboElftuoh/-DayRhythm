import { describe, expect, it } from 'vitest';
import type { DailyRhythmPlan } from '../../../types/dayrhythm';
import { isCupLate, resolveCupVisualState, resolveNextCup, type CupRules } from './cupState';

type Slot = DailyRhythmPlan['hydrationSlots'][number];

const mkSlot = (cupIndex: number, timeMinutes: number, extra: Partial<Slot> = {}): Slot => ({
  cupIndex,
  timeMinutes,
  windowAr: '',
  noteAr: '',
  ...extra,
});

const baseRules: CupRules = { nowMinutes: 600, lowEnergyActive: false, waterPaused: false };

describe('resolveCupVisualState', () => {
  const scheduled = [
    mkSlot(1, 480, { kind: 'wake_electrolyte' }),
    mkSlot(2, 580),
    mkSlot(3, 595),
    mkSlot(4, 660),
    mkSlot(5, 780),
  ];

  it('distinguishes logged, late, elapsed (within grace), next, and upcoming cups', () => {
    const logged = [true, false, false, false, false];
    const next = resolveNextCup(scheduled, logged, 600);
    const nextIndex = next.kind === 'next' ? next.slot.cupIndex - 1 : undefined;

    expect(resolveCupVisualState({ scheduled, logged, idx: 0, rules: baseRules, nextIndex })).toBe('logged');
    expect(resolveCupVisualState({ scheduled, logged, idx: 1, rules: baseRules, nextIndex })).toBe('late');
    expect(resolveCupVisualState({ scheduled, logged, idx: 2, rules: baseRules, nextIndex })).toBe('elapsed');
    expect(resolveCupVisualState({ scheduled, logged, idx: 3, rules: baseRules, nextIndex })).toBe('next');
    expect(resolveCupVisualState({ scheduled, logged, idx: 4, rules: baseRules, nextIndex })).toBe('upcoming');
  });

  it('marks unlogged cups as paused when water reminders are paused (travel mode)', () => {
    const logged = [true, false, false, false, false];
    const pausedRules: CupRules = { ...baseRules, waterPaused: true };
    expect(isCupLate(scheduled, logged, 1, pausedRules)).toBe(false);
    expect(resolveCupVisualState({ scheduled, logged, idx: 1, rules: pausedRules, nextIndex: 3 })).toBe('paused');
    expect(resolveCupVisualState({ scheduled, logged, idx: 3, rules: pausedRules, nextIndex: 3 })).toBe('paused');
    expect(resolveCupVisualState({ scheduled, logged, idx: 0, rules: pausedRules, nextIndex: 3 })).toBe('logged');
  });

  it('marks silent fasting iftar cup as elapsed (never late) once time passes', () => {
    const fastingSlots = [mkSlot(1, 500, { kind: 'wake_electrolyte', silent: true }), mkSlot(2, 660)];
    const logged = [false, false];
    expect(isCupLate(fastingSlots, logged, 0, baseRules)).toBe(false);
    expect(resolveCupVisualState({ scheduled: fastingSlots, logged, idx: 0, rules: baseRules, nextIndex: 1 })).toBe('elapsed');
  });

  it('marks cups logged past a lowered target as logged-extra', () => {
    const logged = [true, true, true, true, true, true];
    expect(resolveCupVisualState({ scheduled, logged, idx: 5, rules: baseRules })).toBe('logged-extra');
  });

  it('renders historical days with logged, logged-extra, and elapsed only (never late or next)', () => {
    const logged = [true, false, true, true, true, true];
    expect(resolveCupVisualState({ scheduled, logged, idx: 0, rules: baseRules, isHistorical: true, historicalTarget: 5 })).toBe('logged');
    expect(resolveCupVisualState({ scheduled, logged, idx: 1, rules: baseRules, isHistorical: true, historicalTarget: 5 })).toBe('elapsed');
    expect(resolveCupVisualState({ scheduled, logged, idx: 5, rules: baseRules, isHistorical: true, historicalTarget: 5 })).toBe('logged-extra');
  });
});
