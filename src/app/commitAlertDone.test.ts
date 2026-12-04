import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const order: string[] = [];
vi.mock('../services/cloudState/alarms', () => ({
  saveDismissedKeyToCloud: vi.fn(async (_uid: string, key: string) => { order.push(`cloud-key:${key}`); return true; }),
}));
vi.mock('../services/cloudState/alertSessions', () => ({
  setCloudAlertSession: vi.fn(async (_uid: string, s: { status: string; occurrenceKey?: string }) => {
    order.push(`cloud-session:${s.status}:${s.occurrenceKey ?? ''}`);
    return true;
  }),
}));

import { commitAlertDone } from './commitAlertDone';
import { isOccurrenceDismissed } from './alarmOccurrenceGuard';

describe('commitAlertDone', () => {
  beforeEach(() => {
    order.length = 0;
    const m = new Map<string, string>();
    const mem = {
      getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
      setItem: (k: string, v: string) => void m.set(k, String(v)),
      removeItem: (k: string) => void m.delete(k),
      clear: () => m.clear(),
    };
    vi.stubGlobal('window', { localStorage: mem, sessionStorage: mem });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('writes local key + completion first, then cloud, then closes UI', () => {
    const key = 'habit_2026-12-02_h1_600';
    commitAlertDone({
      occurrenceKey: key,
      alertId: 'a1',
      effectiveUid: 'u1',
      clientId: 'c1',
      completeLocal: () => order.push(`local-complete:${isOccurrenceDismissed(key)}`),
      closeUi: () => order.push('close'),
    });
    // dismissed key already stored when the completion runs; cloud writes are queued before the UI closes.
    expect(order[0]).toBe('local-complete:true');
    expect(order.indexOf('cloud-key:' + key)).toBeGreaterThan(0);
    expect(order.indexOf(`cloud-session:dismissed:${key}`)).toBeGreaterThan(0);
    expect(order[order.length - 1]).toBe('close');
  });

  it('still closes UI and skips cloud when there is no uid / key', () => {
    commitAlertDone({ clientId: 'c1', closeUi: () => order.push('close') });
    expect(order).toEqual(['close']);
  });

  it('closes UI even if the local completion throws', () => {
    commitAlertDone({
      occurrenceKey: 'k_2026-12-02_1',
      clientId: 'c1',
      completeLocal: () => { throw new Error('boom'); },
      closeUi: () => order.push('close'),
    });
    expect(order).toContain('close');
  });
});
