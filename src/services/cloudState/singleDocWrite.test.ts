import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const batchSet = vi.fn();
const batchCommit = vi.fn().mockResolvedValue(undefined);
const setDoc = vi.fn().mockResolvedValue(undefined);
const doc = vi.fn((...segs: unknown[]) => ({ path: segs.slice(1).join('/') }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), deleteDoc: vi.fn(), doc, getDoc: vi.fn(), getDocs: vi.fn(), onSnapshot: vi.fn(),
  query: vi.fn(), serverTimestamp: () => 'TS', setDoc, updateDoc: vi.fn(), where: vi.fn(),
  FieldPath: class { constructor(readonly parent: string, readonly child: string) {} },
  writeBatch: () => ({ set: batchSet, commit: batchCommit }),
}));
vi.mock('../../firebase/core', () => ({ db: {} }));

describe('cloud settings persistence', () => {
  beforeEach(() => { vi.useFakeTimers(); setDoc.mockClear(); doc.mockClear(); });
  afterEach(() => vi.useRealTimers());

  it('atomically replaces the overlap map while merging sibling settings', async () => {
    const { saveCloudUserSettings } = await import('./saveCloudUserSettings');
    await expect(saveCloudUserSettings('u2', { uiPrefs: { eventOverlap: { kept: true }, showSystemEvents: false } })).resolves.toBe(true);
    const ref = { path: 'users/u2/settings/profile' };
    expect(batchSet).toHaveBeenNthCalledWith(1, ref, expect.objectContaining({
      uiPrefs: { eventOverlap: { kept: true }, showSystemEvents: false },
    }), { merge: true });
    expect(batchSet).toHaveBeenNthCalledWith(2, ref, { uiPrefs: { eventOverlap: { kept: true } } }, {
      mergeFields: [expect.objectContaining({ parent: 'uiPrefs', child: 'eventOverlap' })],
    });
    expect(batchCommit).toHaveBeenCalledTimes(1);
    expect(setDoc).not.toHaveBeenCalled();
  });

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
