// @vitest-environment happy-dom
/** `QuotaExceededError` mid-save: retry, never overwrite newer data, never stamp data that did not land. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { saveCoreStateSnapshot, STORAGE_KEY } from '../../../utils/appHelpers/storage';
import { getStorageWriteFailures } from '../../../utils/persistedSetter';
import { hydrateDriveBackup, type HydrateDriveCtx } from '../../../app/hydrateDriveBackup';
import { MEDS_STORAGE_KEY, MEDS_UPDATED_AT_STORAGE_KEY } from '../../../hooks/medications/storage';
import { HABITS_UPDATED_AT_STORAGE_KEY } from '../../../utils/deletedHabits';
import { applyRemoteHabits, type ApplyRemoteHabitsCtx } from '../../../app/applyRemoteHabits';
import * as drive from '../../googleDriveStorage';

vi.mock('../../googleDriveStorage', () => ({ loadFromGoogleDriveAppData: vi.fn(), cancelPendingDriveUploads: vi.fn() }));

const blocked = new Set<string>();
const mem = new Map<string, string>();
const stub = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (blocked.has(k)) throw new DOMException('full', 'QuotaExceededError');
    mem.set(k, v);
  },
  removeItem: (k: string) => void mem.delete(k),
};
const stored = () => JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '{}');

beforeEach(() => { mem.clear(); blocked.clear(); vi.stubGlobal('localStorage', stub); vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe('quota while autosaving', () => {
  it('keeps the old bundle, then lands the new one when space returns', () => {
    saveCoreStateSnapshot({ a: 1 });
    blocked.add(STORAGE_KEY);
    saveCoreStateSnapshot({ a: 2 });
    expect(stored().a).toBe(1);
    blocked.clear();
    vi.advanceTimersByTime(300);
    expect(stored().a).toBe(2);
  });

  it('a delayed retry never replaces a newer write', () => {
    saveCoreStateSnapshot({ a: 1 });
    blocked.add(STORAGE_KEY);
    saveCoreStateSnapshot({ a: 2 });
    blocked.clear();
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ a: 3 }));
    vi.advanceTimersByTime(10_000);
    expect(stored().a).toBe(3);
  });

  it('reports a write that never landed', () => {
    blocked.add(STORAGE_KEY);
    saveCoreStateSnapshot({ a: 2 });
    vi.advanceTimersByTime(10_000);
    expect(getStorageWriteFailures()).toContain(STORAGE_KEY);
  });
});

describe('quota while restoring a Drive backup', () => {
  const restore = async (data: object) => {
    vi.mocked(drive.loadFromGoogleDriveAppData).mockResolvedValue({ status: 'ok', data: data as never });
    const ref = <T,>(current: T) => ({ current });
    const ctx = new Proxy({
      TRAVEL_STATE_STORAGE_KEY: 'travel', hasHydratedGoogleDriveRef: ref(false), localWriteLockUntilRef: ref(0),
      lifeProfileRef: ref({}), medicationsRef: ref([]), travelStateRef: ref({ updatedAt: 0 }),
      sanctuaryOverrideUntilMsRef: ref(0), showToast: () => {},
    } as Record<string, unknown>, {
      get: (target, key: string) => (key in target || !key.startsWith('set') ? target[key] : () => {}),
    }) as unknown as HydrateDriveCtx;
    await hydrateDriveBackup('token', ctx);
  };

  it('does not stamp medications newer when their list could not be written', async () => {
    localStorage.setItem(MEDS_UPDATED_AT_STORAGE_KEY, '10');
    blocked.add(MEDS_STORAGE_KEY);
    await restore({ medications: [{ id: 'm1', name: 'n', time24: '08:00' }], medicationsUpdatedAt: 500 });
    expect(localStorage.getItem(MEDS_UPDATED_AT_STORAGE_KEY)).toBe('10');
  });

  it('does not stamp habits newer when their list could not be written', async () => {
    localStorage.setItem(HABITS_UPDATED_AT_STORAGE_KEY, '10');
    blocked.add('dayrhythm_habits_v1');
    await restore({ habits: [{ id: 'h1', title: 't' }], habitsUpdatedAt: 500 });
    expect(localStorage.getItem(HABITS_UPDATED_AT_STORAGE_KEY)).toBe('10');
  });
});

describe('quota while applying another device\'s habits', () => {
  it('keeps the old stamp when the list could not be written', () => {
    localStorage.setItem(HABITS_UPDATED_AT_STORAGE_KEY, '10');
    blocked.add('dayrhythm_habits_v1');
    applyRemoteHabits({ habits: [{ id: 'h1', title: 't' }], habitsUpdatedAt: 500 }, {
      habitsRef: { current: [] }, lastSyncedHabitsSigRef: { current: '' }, setHabits: () => {},
      HABITS_STORAGE_KEY: 'dayrhythm_habits_v1',
    } as unknown as ApplyRemoteHabitsCtx);
    expect(localStorage.getItem(HABITS_UPDATED_AT_STORAGE_KEY)).toBe('10');
  });
});
