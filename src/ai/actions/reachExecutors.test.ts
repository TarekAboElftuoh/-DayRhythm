import { expect, it, vi } from 'vitest';
import { executeFocusActions, sanitizeFocusProposal, type FocusDeps } from './focus';
import { executeShieldActions, sanitizeShieldProposal } from './shield';

it.each(['adhanMinutes','prayerDurations','prayerSilenceMinutes','fajrSilenceMinutes','oneTimeSilenceMinutes'])(
  'rejects %s in new proposals', key => {
    const extra = { [key]: 12 };
    expect(sanitizeFocusProposal({ operation: 'reset', ...extra })).toBeNull();
    expect(sanitizeShieldProposal({ operation: 'set_pc_grayscale', enabled: true, ...extra })).toBeNull();
  });

it('resets active focus without marking it complete', () => {
  const resetFocus = vi.fn(), completeFocus = vi.fn();
  const deps = { controller: () => ({ resetFocus, completeFocus }), pomodoro: () => ({ isRunning: true }) } as unknown as FocusDeps;
  executeFocusActions([{ operation: 'reset' }], deps);
  expect(resetFocus).toHaveBeenCalledOnce();
  expect(completeFocus).not.toHaveBeenCalled();
});

it('keeps existing shield state and rejects non-boolean grayscale', () => {
  let state = { enabled: true, snoozeUntilEpochMs: 555, pcGrayscale: false };
  const deps = { read: () => state, write: (next: typeof state) => { state = next; }, nowMs: Date.now };
  const operation = 'set_pc_grayscale';
  expect(() => executeShieldActions([{ operation, enabled: 1 }], deps)).toThrow();
  executeShieldActions([{ operation, enabled: true }], deps);
  expect(state).toEqual({ enabled: true, snoozeUntilEpochMs: 555, pcGrayscale: true });
});
