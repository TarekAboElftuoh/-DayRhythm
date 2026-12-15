import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addDismissedKeys,
  buildOccurrenceKey,
  hasFiredInSession,
  isLiveTransition,
  isOccurrenceDismissed,
  markFiredInSession,
  readDismissedKeys,
  shouldAcceptRemoteTrigger,
} from './alarmOccurrenceGuard';

function memStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: (i: number) => Array.from(m.keys())[i] ?? null,
    get length() {
      return m.size;
    },
  } as Storage;
}

const NOW = Date.UTC(2026, 11, 2, 10, 0, 0);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubGlobal('window', { localStorage: memStorage(), sessionStorage: memStorage() });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('dismissed-list date pruning', () => {
  it('never evicts today\'s keys no matter how many are merged', () => {
    const today = Array.from({ length: 450 }, (_, i) => buildOccurrenceKey(`t${i}`, '2026-12-02', i));
    addDismissedKeys(today);
    addDismissedKeys(['cloud_2026-12-02_1']);
    const stored = readDismissedKeys();
    expect(stored).toHaveLength(451);
    expect(stored).toContain(today[0]);
    expect(stored[stored.length - 1]).toBe('cloud_2026-12-02_1');
  });

  it('drops keys older than the retention window, keeps recent days', () => {
    addDismissedKeys(['old_2026-11-20_100', 'yday_2026-12-01_100', 'today_2026-12-02_100']);
    const stored = readDismissedKeys();
    expect(stored).not.toContain('old_2026-11-20_100');
    expect(stored).toContain('yday_2026-12-01_100');
    expect(stored).toContain('today_2026-12-02_100');
  });
});

describe('±2 minute clock tolerance', () => {
  it('treats ±2 min of a dismissed key as dismissed, 3 min as not', () => {
    addDismissedKeys([buildOccurrenceKey('blk', '2026-12-02', 600)]);
    expect(isOccurrenceDismissed(buildOccurrenceKey('blk', '2026-12-02', 598))).toBe(true);
    expect(isOccurrenceDismissed(buildOccurrenceKey('blk', '2026-12-02', 602))).toBe(true);
    expect(isOccurrenceDismissed(buildOccurrenceKey('blk', '2026-12-02', 603))).toBe(false);
    expect(isOccurrenceDismissed(buildOccurrenceKey('other', '2026-12-02', 600))).toBe(false);
  });
});

describe('remote replay rejection', () => {
  const key = buildOccurrenceKey('blk', '2026-12-02', 600);

  it('rejects a trigger with no occurrenceKey', () => {
    expect(shouldAcceptRemoteTrigger(undefined, NOW)).toBe(false);
  });

  it('rejects an already-dismissed key', () => {
    addDismissedKeys([key]);
    expect(shouldAcceptRemoteTrigger(key, NOW)).toBe(false);
  });

  it('rejects a stale trigger, accepts a fresh one', () => {
    expect(shouldAcceptRemoteTrigger(key, NOW - 600_000)).toBe(false);
    expect(shouldAcceptRemoteTrigger(key, NOW - 10_000)).toBe(true);
  });
});

describe('mount in the same minute', () => {
  it('fires only when the mount minute equals the trigger minute, and not again once marked/dismissed', () => {
    expect(isLiveTransition(null, 600, 598)).toBe(false); // past on mount -> no ghost
    expect(isLiveTransition(null, 600, 600)).toBe(true); // live right now
    const key = buildOccurrenceKey('blk', '2026-12-02', 600);
    markFiredInSession(key);
    expect(hasFiredInSession(key)).toBe(true);
    addDismissedKeys([key]);
    expect(isOccurrenceDismissed(key)).toBe(true);
    // refresh later in same minute: recalculation can't re-fire a dismissed key
    expect(isLiveTransition(600, 600, 600)).toBe(true);
    expect(isOccurrenceDismissed(key)).toBe(true);
  });
});

describe('dismissed-keys update event', () => {
  it('fires dr:dismissed-keys once per save and not for an empty save', () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal('window', { localStorage: memStorage(), sessionStorage: memStorage(), dispatchEvent });
    addDismissedKeys([]);
    expect(dispatchEvent).not.toHaveBeenCalled();
    addDismissedKeys(['med_m_2026-12-02_480']);
    expect(dispatchEvent).toHaveBeenCalledTimes(1);
    expect((dispatchEvent.mock.calls[0][0] as Event).type).toBe('dr:dismissed-keys');
  });
});
