import { describe, expect, it, vi } from 'vitest';
import type { PersistentAlertItem } from '../../components/PersistentAlertOverlay';
import { executeAlarmActions, type AlarmDeps } from './alarm';

const card = (extra: Partial<PersistentAlertItem> = {}) => ({ id: 'a1', occurrenceKey: 'k1', ...extra }) as PersistentAlertItem;

function setup(current: PersistentAlertItem | null, early = false, queued: PersistentAlertItem[] = []) {
  return {
    current: () => current, queued: () => queued, acknowledge: vi.fn(), snooze: vi.fn(), complete: vi.fn(),
    stopChargeAlert: vi.fn(), removeQueued: vi.fn(), dismissMedication: vi.fn(), blockEarlyDose: vi.fn(() => early),
  } satisfies AlarmDeps;
}

describe('alarm actions', () => {
  it('completes the exact occurrence', () => {
    const deps = setup(card());
    executeAlarmActions([{ operation: 'complete_active', occurrenceKey: 'k1' }], deps);
    deps.acknowledge.mock.calls[0][0].completeLocal?.();
    expect(deps.complete).toHaveBeenCalledOnce();
  });
  it('rejects a stale key or a missing card', () => {
    for (const deps of [setup(card()), setup(null)]) {
      expect(() => executeAlarmActions([{ operation: 'dismiss_active', occurrenceKey: 'old' }], deps)).toThrow();
      expect(deps.acknowledge).not.toHaveBeenCalled();
    }
  });
  it('never logs an early dose', () => {
    const deps = setup(card({ medicationId: 'm' }), true);
    expect(() => executeAlarmActions([{ operation: 'complete_active', occurrenceKey: 'k1' }], deps)).toThrow();
    expect(deps.acknowledge).not.toHaveBeenCalled();
  });
  it('dismiss_all clears waiting cards and never completes', () => {
    const deps = setup(card({ medicationId: 'm' }), false, [card({ id: 'b', occurrenceKey: 'k2' })]);
    executeAlarmActions([{ operation: 'dismiss_all' }], deps);
    expect(deps.acknowledge).toHaveBeenCalledExactlyOnceWith({ occurrenceKey: 'k2' });
    expect(deps.dismissMedication).toHaveBeenCalledOnce();
    expect(deps.complete).not.toHaveBeenCalled();
  });
  it('removes a waiting card that has no key, by id', () => {
    const deps = setup(card(), false, [card({ id: 'snoozed', occurrenceKey: undefined })]);
    executeAlarmActions([{ operation: 'dismiss_all' }], deps);
    expect(deps.removeQueued).toHaveBeenCalledExactlyOnceWith('snoozed');
    expect(deps.acknowledge).toHaveBeenCalledExactlyOnceWith({ occurrenceKey: 'k1' });
  });
  it('snoozes only 5, 10 or 15', () => {
    const deps = setup(card());
    expect(() => executeAlarmActions([{ operation: 'snooze_active', occurrenceKey: 'k1', minutes: 7 }], deps)).toThrow();
    executeAlarmActions([{ operation: 'snooze_active', occurrenceKey: 'k1', minutes: 10 }], deps);
    expect(deps.snooze).toHaveBeenCalledWith(expect.anything(), 10);
  });
});
