import { beforeEach, describe, expect, it, vi } from 'vitest';
import { writeAuthHint } from '../services/authHint';
import { OFFLINE_CAL_PREFIX, OFFLINE_GMAIL_PREFIX } from '../utils/appHelpers/storage';
import { bootCalendarEvents, bootCalendarList, bootGmailDigest, bootGmailScanned, resetBootWorkspaceMemo } from './workspaceBootCache';

function memStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k: string) => m.get(k) ?? null,
    key: (i: number) => [...m.keys()][i] ?? null,
    removeItem: (k: string) => void m.delete(k),
    setItem: (k: string, v: string) => void m.set(k, String(v)),
  };
}


describe('workspaceBootCache (frame-1 data)', () => {
  beforeEach(() => {
    vi.stubGlobal('localStorage', memStorage());
    resetBootWorkspaceMemo();
  });

  it('is empty for a user without a hint', () => {
    localStorage.setItem(`${OFFLINE_CAL_PREFIX}u1`, JSON.stringify({ calendars: [{ id: 'c' }] }));
    expect(bootCalendarList()).toEqual([]);
    expect(bootGmailScanned()).toBe(0);
  });

  it('returns cached Calendar and Gmail for the remembered uid', () => {
    writeAuthHint({ uid: 'u1', email: 'a@b.c' });
    localStorage.setItem(`${OFFLINE_CAL_PREFIX}u1`, JSON.stringify({ calendars: [{ id: 'c' }], events: [{ id: 'e' }] }));
    localStorage.setItem(`${OFFLINE_GMAIL_PREFIX}u1`, JSON.stringify({ digestItems: [{ id: 'g' }], scannedCount: 7 }));
    expect(bootCalendarList()).toHaveLength(1);
    expect(bootCalendarEvents()).toHaveLength(1);
    expect(bootGmailDigest()).toHaveLength(1);
    expect(bootGmailScanned()).toBe(7);
  });

  it('does not leak another uid cache', () => {
    writeAuthHint({ uid: 'u2', email: '' });
    localStorage.setItem(`${OFFLINE_CAL_PREFIX}u1`, JSON.stringify({ events: [{ id: 'e' }] }));
    expect(bootCalendarEvents()).toEqual([]);
  });
});
