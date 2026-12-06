import { afterEach, describe, expect, it, vi } from 'vitest';
import { enqueueCloudSettingsSave, fetchCloudUserSettings } from './hydrationAndSettings';

const getDoc = vi.hoisted(() => vi.fn());
const setDoc = vi.hoisted(() => vi.fn());
const page = vi.hoisted(() => {
  const target = new EventTarget();
  vi.stubGlobal('window', target);
  vi.stubGlobal('document', new EventTarget());
  return target;
});
vi.mock('../../firebase/core', () => ({ db: {} }));
vi.mock('firebase/firestore', async (importOriginal) => ({
  ...(await importOriginal<typeof import('firebase/firestore')>()),
  doc: (_db: unknown, ...path: string[]) => path.join('/'),
  getDoc,
  setDoc,
}));

const missing = { exists: () => false };
const found = (data: object) => ({ exists: () => true, data: () => data });
const offline = new Error('client is offline');

describe('fetchCloudUserSettings', () => {
  it('returns null only when both documents are missing', async () => {
    getDoc.mockResolvedValue(missing);
    await expect(fetchCloudUserSettings('u1')).resolves.toBeNull();
  });

  it('throws when the reads fail', async () => {
    getDoc.mockRejectedValue(offline);
    await expect(fetchCloudUserSettings('u1')).rejects.toThrow('offline');
  });

  it('throws on a partial failure instead of returning half an account', async () => {
    getDoc.mockImplementation(async (path: string) => {
      if (path.endsWith('profile')) throw offline;
      return found({ targetCups: 8 });
    });
    await expect(fetchCloudUserSettings('u1')).rejects.toThrow('offline');
  });
});

afterEach(() => vi.useRealTimers());

it('treats cached data as offline population and never confirms an empty account', async () => {
  getDoc.mockResolvedValueOnce({ ...found({ targetCups: 12 }), metadata: { fromCache: true } })
    .mockResolvedValueOnce(missing);
  const onCache = vi.fn();
  await expect(fetchCloudUserSettings('cached', onCache)).rejects.toThrow('server snapshot');
  expect(onCache).toHaveBeenCalledWith({ targetCups: 12 });
});

it('accepts a server snapshot that has unconfirmed local writes', async () => {
  const meta = { fromCache: false, hasPendingWrites: true };
  getDoc.mockResolvedValueOnce({ ...found({ targetCups: 12 }), metadata: meta })
    .mockResolvedValueOnce({ ...missing, metadata: meta });
  await expect(fetchCloudUserSettings('pending')).resolves.toEqual({ targetCups: 12 });
});

it('coalesces partial patches without undefined fields and acknowledges the durable write', async () => {
  vi.useFakeTimers();
  setDoc.mockReset().mockResolvedValue(undefined);
  const completed = vi.fn();
  const a = enqueueCloudSettingsSave('coalesce', { adhanOverrideSilent: true, appSettings: undefined }).then((saved) => { completed(saved); });
  const b = enqueueCloudSettingsSave('coalesce', { includeBiweeklyPcCleanup: false });
  await vi.advanceTimersByTimeAsync(499);
  expect(completed).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  await expect(Promise.all([a, b])).resolves.toEqual([undefined, true]);
  expect(setDoc).toHaveBeenCalledTimes(1);
  const written = setDoc.mock.calls[0][1];
  expect(written).toMatchObject({ adhanOverrideSilent: true, includeBiweeklyPcCleanup: false });
  for (const key of ['appSettings', 'deviceSettings', 'uiPrefs', 'lifeProfile']) {
    expect(written).not.toHaveProperty(key);
  }
});

it('keeps completion pending through a failed write and acknowledges retry', async () => {
  vi.useFakeTimers();
  setDoc.mockReset().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
  const completed = vi.fn();
  const saved = enqueueCloudSettingsSave('retry', { quietMode: 'silent_all' }).then(completed);
  await vi.advanceTimersByTimeAsync(500);
  expect(completed).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(2000);
  await saved;
  expect(completed).toHaveBeenCalledWith(true);
  expect(setDoc).toHaveBeenCalledTimes(2);
});

it('flushes queued settings on pagehide', async () => {
  vi.useFakeTimers();
  setDoc.mockReset().mockResolvedValue(undefined);
  const saved = enqueueCloudSettingsSave('pagehide', { quietMode: 'normal' });
  page.dispatchEvent(new Event('pagehide'));
  await expect(saved).resolves.toBe(true);
  expect(setDoc).toHaveBeenCalledTimes(1);
});
