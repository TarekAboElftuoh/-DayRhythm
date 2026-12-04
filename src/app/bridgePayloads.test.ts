import { describe, expect, it, vi } from 'vitest';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { dismissDecision } from './alertMatch';
import { buildChargeNativeAlert, isUpdateBusy } from './bridgePayloads';
import { completeQueuedItem } from './completeAlertItem';

describe('update-status', () => {
  it('reads `status`, falling back to `state`', () => {
    expect(isUpdateBusy({ status: 'checking' })).toBe(true);
    expect(isUpdateBusy({ status: 'downloading' })).toBe(true);
    expect(isUpdateBusy({ state: 'checking' })).toBe(true);
    for (const status of ['applied', 'error', 'up_to_date']) expect(isUpdateBusy({ status })).toBe(false);
    expect(isUpdateBusy({ status: 'error', state: 'checking' })).toBe(false);
  });
});

describe('Android queued "تم" completion ids', () => {
  const run = (item: Parameters<typeof completeQueuedItem>[0]) => {
    const deps = { completeDayTask: vi.fn(), completeGoogleTask: vi.fn(), completeBlock: vi.fn() };
    completeQueuedItem(item, deps);
    return [deps.completeDayTask.mock.calls, deps.completeGoogleTask.mock.calls, deps.completeBlock.mock.calls];
  };

  it('routes each id to exactly one owner', () => {
    expect(run({ dayTaskId: 'd1', blockId: 'b1' })).toEqual([[['d1']], [], []]);
    expect(run({ alarmId: 'daytask_d2_2026-12-04_600' })).toEqual([[['d2']], [], []]);
    expect(run({ taskId: 't1', taskListId: 'l1' })).toEqual([[], [['t1', 'l1', '']], []]);
    expect(run({ blockId: 'b1' })).toEqual([[], [], [['b1']]]);
    expect(run({ alarmId: 'occ_1' })).toEqual([[], [], []]);
    expect(run({ blockId: 'habit_h1' })).toEqual([[], [], []]);
  });
});

describe('alert-dismissed', () => {
  const keyed = { id: 'new', occurrenceKey: 'k_new', createdAtMs: 2 };
  const charge = { id: 'charge_a', createdAtMs: 1 };
  const win = (alertId: string, occurrenceKey = '') => ({ remote: true, action: 'win_dismiss', alertId, occurrenceKey });

  it('never lets a key-less dismissal close an unrelated newer card', () => {
    expect(dismissDecision(keyed, win('charge_old'))).toBe('ignore');
    expect(dismissDecision(keyed, { occurrenceKey: '' })).toBe('ignore');
    expect(dismissDecision({ id: 'charge_b', createdAtMs: 2 }, win('charge_a'))).toBe('ignore');
  });

  it('has the page sync a Windows dismissal', () => {
    expect(dismissDecision(charge, win('charge_a'))).toBe('ack');
    expect(dismissDecision(keyed, win('new', 'k_new'))).toBe('ack');
    // Late keyed dismissal: still recorded, the handler leaves the shown card alone.
    expect(dismissDecision(keyed, win('old', 'k_old'))).toBe('ack');
  });

  it('only closes locally for an Android dismissal', () => {
    expect(dismissDecision(keyed, { remote: true, occurrenceKey: 'k_new', action: 'native_dismiss' })).toBe('close');
    expect(dismissDecision(keyed, { remote: true, occurrenceKey: 'k_old', action: 'native_dismiss' })).toBe('ignore');
    expect(dismissDecision(charge, { remote: true, alertId: 'charge', action: 'unplugged' })).toBe('close');
  });
});

describe('Windows charge native-alert', () => {
  it('carries occurrenceKey, snoozeMinutes and description without inventing a key', () => {
    const item: PersistentAlertItem = {
      id: 'charge_a', emoji: '🔋', title: 't', sourceLabel: 's', time12h: '1', category: 'general',
      createdAtMs: 1, durationMs: 60_000,
    };
    expect(buildChargeNativeAlert(item)).toMatchObject({
      type: 'native-alert', id: 'charge_a', category: 'charge', occurrenceKey: '', description: '', snoozeMinutes: 5,
    });
  });
});
