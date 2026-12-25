import { describe, expect, it, vi } from 'vitest';
import { hydrateDriveBackup, type HydrateDriveCtx } from './hydrateDriveBackup';
import type { HydrationDayLog } from '../types/dayrhythm';

const drive = vi.hoisted(() => ({ backup: {} as Record<string, unknown> }));
vi.mock('../services/googleDriveStorage', () => ({ loadFromGoogleDriveAppData: async () => ({ status: 'ok', data: drive.backup }) }));
vi.mock('../firebase', () => ({}));
vi.mock('../utils/appHelpers', () => ({ STORAGE_KEY: 'state' }));
vi.mock('../components/logoRegistry', () => ({ SELECTED_LOGO_STORAGE_KEY: 'logo' }));
vi.mock('./sanitizers', () => ({}));

const day = (dateKey: string, ids: string[], target = 8): HydrationDayLog => ({
  dateKey,
  labelAr: 'x',
  cupsLogged: ids.length,
  targetCups: target,
  slots: Array.from({ length: Math.max(target, ids.length) }, (_, i) => i < ids.length),
  slotOpIds: Array.from({ length: Math.max(target, ids.length) }, (_, i) => ids[i] ?? ''),
});
const ids = (prefix: string, n: number) => Array.from({ length: n }, (_, i) => `${prefix}${i}`);
const week = (cups: (i: number) => string[]) =>
  Array.from({ length: 7 }, (_, i) => day(`2026-11-${23 + i}`, cups(i)));

async function restore(local: HydrationDayLog[], saved: HydrationDayLog[]) {
  vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => undefined });
  drive.backup = { updatedAtMs: 5, hydrationHistory: saved };
  let history = local;
  await hydrateDriveBackup('token', {
    lastFirestoreUpdatedAtRef: { current: 0 },
    localWriteLockUntilRef: { current: 0 },
    hasHydratedGoogleDriveRef: { current: false },
    setHydrationHistory: (u: (prev: HydrationDayLog[]) => HydrationDayLog[]) => { history = u(history); },
    setGoogleDriveSynced: vi.fn(),
    showToast: vi.fn(),
  } as unknown as HydrateDriveCtx);
  return history;
}

describe('Drive restore', () => {
  it('never drops logged cups and unions the two copies', async () => {
    const out = await restore(week(() => ids('mine', 3)), week((i) => (i === 6 ? ['drive'] : [])));
    expect(out.map((d) => d.cupsLogged)).toEqual([3, 3, 3, 3, 3, 3, 4]);
  });

  it('keeps today when the backup is from an earlier date, in old day-N format', async () => {
    const saved = week((i) => ids('old', i === 6 ? 5 : 0)).map((d, i) => ({
      ...d,
      dateKey: i === 6 ? '2026-11-28' : `day-${i}`,
      slotOpIds: undefined,
    }));
    const out = await restore(week((i) => (i === 6 ? ids('mine', 2) : [])), saved);
    expect([out[5].dateKey, out[5].cupsLogged]).toEqual(['2026-11-28', 5]);
    expect([out[6].dateKey, out[6].cupsLogged]).toEqual(['2026-11-29', 2]);
  });

  it('restores capsuleSoundKey without overwriting local capsule geometry when migrated', async () => {
    const store = new Map<string, string>([
      ['dayrhythm_local_only_migrated_v1', JSON.stringify(['capsule', 'deviceSettings'])],
    ]);
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    });
    vi.stubGlobal('window', { localStorage: globalThis.localStorage });
    drive.backup = {
      updatedAtMs: 10,
      capsuleSoundKey: 'none',
      capsulePrefs: { orientation: 'vertical', size: 'lg' },
      deviceSettings: { liveAlertsEnabled: false },
    };
    let capsule = { orientation: 'horizontal' as const, size: 'md' as const, soundKey: 'default' };
    const setDeviceSettings = vi.fn();
    await hydrateDriveBackup('token', {
      lastFirestoreUpdatedAtRef: { current: 0 },
      localWriteLockUntilRef: { current: 0 },
      hasHydratedGoogleDriveRef: { current: false },
      setCapsulePrefs: (u: unknown) => {
        capsule = typeof u === 'function' ? (u as (p: typeof capsule) => typeof capsule)(capsule) : (u as typeof capsule);
      },
      setDeviceSettings,
      setGoogleDriveSynced: vi.fn(),
      showToast: vi.fn(),
    } as unknown as HydrateDriveCtx);
    expect(capsule).toEqual({ orientation: 'horizontal', size: 'md', soundKey: 'none' });
    expect(setDeviceSettings).not.toHaveBeenCalled();
  });
});
