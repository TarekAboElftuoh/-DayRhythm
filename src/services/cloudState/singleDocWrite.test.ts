import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const setDoc = vi.fn().mockResolvedValue(undefined);
const doc = vi.fn((...segs: unknown[]) => ({ path: segs.slice(1).join('/') }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), deleteDoc: vi.fn(), doc, getDoc: vi.fn(), getDocs: vi.fn(), onSnapshot: vi.fn(),
  query: vi.fn(), serverTimestamp: () => 'TS', setDoc, updateDoc: vi.fn(), where: vi.fn(),
}));
vi.mock('../../firebase/core', () => ({ db: {} }));

describe('cloud settings persistence', () => {
  beforeEach(() => { vi.useFakeTimers(); setDoc.mockClear(); doc.mockClear(); });
  afterEach(() => vi.useRealTimers());

  it('writes exactly one Firestore doc (settings/profile) per coalesced flush', async () => {
    const { enqueueCloudSettingsSave } = await import('./hydrationAndSettings');
    void enqueueCloudSettingsSave('u1', {
      adhanOverrideSilent: true,
      surfaceTheme: 'obsidian',
      deviceSettings: { liveAlertsEnabled: false },
    } as never);
    void enqueueCloudSettingsSave('u1', { quietMode: 'normal' } as never);
    await vi.advanceTimersByTimeAsync(500);
    expect(setDoc).toHaveBeenCalledTimes(1);
    expect(doc).toHaveBeenCalledWith(expect.anything(), 'users', 'u1', 'settings', 'profile');
    expect(setDoc.mock.calls[0][1]).toMatchObject({
      adhanOverrideSilent: true,
      quietMode: 'normal',
      surfaceTheme: 'obsidian',
    });
    // Device-only settings never reach the account.
    expect(setDoc.mock.calls[0][1]).not.toHaveProperty('deviceSettings');
  });
});
