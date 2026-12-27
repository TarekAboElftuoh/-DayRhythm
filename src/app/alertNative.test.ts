import { describe, expect, it } from 'vitest';
import type { PersistentAlertItem } from '../components/PersistentAlertOverlay';
import { buildCloudAlertTrigger } from './cloudAlertTrigger';
import { alertRef, resolveNativeDoneItem } from './nativeCard';

const shown: PersistentAlertItem = {
  id: 'k1', occurrenceKey: 'k1', emoji: '📅', title: 't', sourceLabel: 's', time12h: '',
  category: 'general', createdAtMs: 0, durationMs: 60_000, blockId: 'b1',
};

describe('native card refs', () => {
  it('names a card by occurrenceKey, else id', () => {
    expect(alertRef({ occurrenceKey: 'k', id: 'i' })).toBe('k');
    expect(alertRef({ occurrenceKey: '', id: 'i' })).toBe('i');
    expect(alertRef(null)).toBe('');
  });

  it('completes the shown card only for its own ref', () => {
    expect(resolveNativeDoneItem(shown, { id: 'k1', occurrenceKey: 'k1' })).toEqual({ item: shown, isCurrent: true });
    const other = resolveNativeDoneItem(shown, {
      id: 'x', occurrenceKey: 'k2', category: 'general', habitId: '', taskId: 'g1', taskListId: 'l1',
    });
    expect(other.isCurrent).toBe(false);
    expect(other.item).toMatchObject({ occurrenceKey: 'k2', taskId: 'g1', taskListId: 'l1' });
    expect(other.item.habitId).toBeUndefined();
    expect(other.item.blockId).toBeUndefined();
  });
});

describe('relayed sound rules', () => {
  it('keeps the sender sound family and silence rule', () => {
    expect(buildCloudAlertTrigger({ kind: 'prayer', soundFamily: 'prayer', muted: true }).options)
      .toMatchObject({ soundFamily: 'prayer', soundRule: 'vibrate' });
    const plain = buildCloudAlertTrigger({ soundFamily: 'nope' }).options;
    expect(plain).not.toHaveProperty('soundFamily');
    expect(plain).not.toHaveProperty('soundRule');
  });
});
