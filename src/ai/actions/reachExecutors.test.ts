import { expect, it, vi } from 'vitest';
import { executeAppCommands, sanitizeAppCommand } from './appCommands';
import { sanitizeDayAction } from './day';
import { executeFocusActions, sanitizeFocusProposal, type FocusDeps } from './focus';
import { executeShieldActions, sanitizeShieldProposal } from './shield';

it.each(['refresh_gps','backup_now','refresh_workspace','export_backup','check_update','ring_phone','clear_silent_inbox'])(
  'dispatches only the approved command %s', async operation => {
    const run = vi.fn();
    const deps = { [operation]: run };
    expect(sanitizeAppCommand({ operation })).toEqual({ operation });
    expect(run).not.toHaveBeenCalled();
    await executeAppCommands([{ operation }], deps);
    expect(run).toHaveBeenCalledOnce();
  });

it('limits navigation to host destinations and rejects malformed batches before dispatch', async () => {
  const run = vi.fn();
  const deps = { screens: new Map([['settings.sleep', run]]) };
  const operation = 'open_screen';
  const action = { operation, screen: 'settings.sleep' };
  await expect(executeAppCommands([action, { operation: 'restore_backup' }], deps)).rejects.toThrow();
  await expect(executeAppCommands([{ operation, screen: 'unknown' }], deps)).rejects.toThrow();
  expect(run).not.toHaveBeenCalled();
  await executeAppCommands([action], deps);
  expect(run).toHaveBeenCalledOnce();
});

it.each(['adhanMinutes','prayerDurations','prayerSilenceMinutes','fajrSilenceMinutes','oneTimeSilenceMinutes'])(
  'rejects %s in new proposals', key => {
    const extra = { [key]: 12 };
    expect(sanitizeAppCommand({ operation: 'backup_now', ...extra })).toBeNull();
    expect(sanitizeDayAction({ operation: 'auto_place', ...extra })).toBeNull();
    expect(sanitizeFocusProposal({ operation: 'reset', ...extra })).toBeNull();
    expect(sanitizeShieldProposal({ operation: 'set_pc_grayscale', enabled: true, ...extra })).toBeNull();
  });

it('matches Home shift limits and step and validates move inputs', () => {
  const shift = { operation: 'shift_day', overflow: 'tomorrow' };
  for (const [minutes, expected] of [[1,5],[13,15],[140,120]]) {
    expect(sanitizeDayAction({ ...shift, minutes })).toEqual({ ...shift, minutes: expected });
  }
  expect(sanitizeDayAction({ ...shift, minutes: -1 })).toBeNull();
  expect(sanitizeDayAction({ operation: 'move_item', itemId: 'a', time24: '24:00' })).toBeNull();
  expect(sanitizeDayAction({ operation: 'move_item', itemId: 'a', time24: '12:03' })).toBeNull();
  expect(sanitizeDayAction({ operation: 'delete_block', blockId: 'locked_prayer_asr' })).toBeNull();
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
