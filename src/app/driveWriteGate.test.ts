/** Audit 2.3: Drive is never overwritten before it was really read. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DriveReadResult } from '../services/googleDriveStorage';

const h = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn(async (_t: string, _b: unknown, _canWrite?: () => boolean) => true),
  cancel: vi.fn(),
  token: vi.fn(),
}));
vi.mock('react', () => ({
  useCallback: (f: unknown) => f, useRef: (v: unknown) => ({ current: v }), useEffect: (fn: () => void) => { fn(); },
}));
vi.mock('../services/googleDriveStorage', () => ({
  loadFromGoogleDriveAppData: h.load, saveToGoogleDriveAppData: h.save, cancelPendingDriveUploads: h.cancel,
}));
vi.mock('../services/googleCalendarAuth', () => ({ getOrRefreshCalendarAccessToken: h.token }));

import { AccountHydration } from './accountHydration';
import { useAutoBackupEffects, type UseAutoBackupEffectsParams } from './useAutoBackupEffects';
import { useDriveSync, type UseDriveSyncParams } from './useDriveSync';

const ref = <T,>(current: T) => ({ current });
const failed: DriveReadResult = { status: 'error', reason: 'http_500' };
let win: EventTarget;

beforeEach(() => {
  vi.useFakeTimers();
  const store = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: () => {},
  });
  win = Object.assign(new EventTarget(), {
    localStorage, setTimeout: (f: () => void, ms?: number) => setTimeout(f, ms), clearTimeout: (t?: number) => clearTimeout(t),
  });
  vi.stubGlobal('window', win);
  vi.stubGlobal('document', Object.assign(new EventTarget(), { visibilityState: 'visible' }));
  h.load.mockReset();
  h.save.mockClear();
  h.cancel.mockClear();
  h.token.mockReset().mockResolvedValue('token');
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

function mount(driveRef = false) {
  const session = new AccountHydration('u1');
  session.applyBaseline({}, () => {});
  const hydrated = ref(driveRef);
  const p = {
    account: ref(session), hasHydratedGoogleDriveRef: hydrated, hasHydratedRemoteRef: ref(true), isLoadingSettingsRef: ref(false),
    isSavingGoogleDriveRef: ref(false), localWriteLockUntilRef: ref(0), lastServerFieldsRef: ref({}), quietModeRef: ref('off'),
    setGoogleDriveSynced: vi.fn(), setIsSyncingGoogleDrive: vi.fn(), setChatMessages: vi.fn(), showToast: vi.fn(),
    medications: [], hydrationHistory: [], creativeActivities: [], habits: [], memories: [], chatMessages: [],
    lifeProfile: {}, capsulePrefs: { soundKey: 'default' }, pushToTasksVaultImmediately: vi.fn(),
  };
  const drive = useDriveSync(p as unknown as UseDriveSyncParams);
  const autoBackup = async () => {
    useAutoBackupEffects(p as unknown as UseAutoBackupEffectsParams);
    await vi.advanceTimersByTimeAsync(61_000);
  };
  return { p, hydrated, drive, autoBackup };
}

describe.each<[string, () => void]>([
  ['HTTP 500', () => h.load.mockResolvedValue(failed)],
  ['HTTP 401', () => h.load.mockResolvedValue({ status: 'error', reason: 'http_401' })],
  ['a thrown network error', () => h.load.mockRejectedValue(new TypeError('offline'))],
  ['no token', () => h.token.mockResolvedValue(null)],
])('a Drive read that ends in %s', (_name, arrange) => {
  it('is not marked hydrated and blocks both writers', async () => {
    arrange();
    const { hydrated, drive, autoBackup, p } = mount();
    expect(await drive.hydrateGoogleDriveOnce()).toBe(false);
    expect(hydrated.current).toBe(false);
    await autoBackup();
    expect(await drive.pushFullCloudBackupImmediately()).toBe(false);
    expect(h.save).not.toHaveBeenCalled();
    expect(p.showToast).not.toHaveBeenCalled();
  });
});

it('an offline launch that only set the flag still blocks both writers', async () => {
  h.load.mockResolvedValue(failed);
  const { drive, autoBackup } = mount(true);
  await autoBackup();
  expect(await drive.pushFullCloudBackupImmediately()).toBe(false);
  expect(h.save).not.toHaveBeenCalled();
});

it('a failure after an earlier good read closes writing again', async () => {
  h.load.mockResolvedValueOnce({ status: 'not_found' }).mockResolvedValue(failed);
  const { drive, autoBackup } = mount();
  expect(await drive.hydrateGoogleDriveOnce()).toBe(true);
  expect(await drive.hydrateGoogleDriveOnce()).toBe(false);
  await autoBackup();
  expect(await drive.pushFullCloudBackupImmediately()).toBe(false);
  expect(h.save).not.toHaveBeenCalled();
});

it('both writers work once Drive confirmed there is no backup', async () => {
  h.load.mockResolvedValue({ status: 'not_found' });
  const { drive, autoBackup } = mount();
  await drive.hydrateGoogleDriveOnce();
  await autoBackup();
  expect(await drive.pushFullCloudBackupImmediately()).toBe(true);
  expect(h.save).toHaveBeenCalledTimes(2);
});

it('coming back online reads Drive again silently, and keeps the chat on screen', async () => {
  h.load.mockResolvedValueOnce(failed).mockResolvedValue({ status: 'ok', data: { updatedAtMs: 5, chatMessages: [{ id: 'old' }] } });
  const { drive, p } = mount();
  p.chatMessages = [{ id: 'a' }, { id: 'b' }] as never;
  const live = useDriveSync(p as unknown as UseDriveSyncParams);
  await drive.hydrateGoogleDriveOnce();
  p.setIsSyncingGoogleDrive.mockClear();
  // The write that finds Drive unread restores first and leaves the upload to the autosave.
  expect(await live.pushFullCloudBackupImmediately()).toBe(false);
  expect(h.save).not.toHaveBeenCalled();
  expect(await live.pushFullCloudBackupImmediately()).toBe(true);
  expect(p.showToast).not.toHaveBeenCalled();
  expect(p.setChatMessages).not.toHaveBeenCalled();
  h.load.mockClear();
  win.dispatchEvent(new Event('online'));
  await vi.advanceTimersByTimeAsync(0);
  expect(h.load).not.toHaveBeenCalled();
});

it('a token renewal after a failed read restores silently and keeps what is on screen', async () => {
  h.load.mockResolvedValueOnce(failed).mockResolvedValue({
    status: 'ok', data: { updatedAtMs: 5, chatMessages: [{ id: 'old' }], selectedLogoId: 'old', capsuleSoundKey: 'none' },
  });
  const { p } = mount();
  p.chatMessages = [{ id: 'a' }, { id: 'b' }] as never;
  const onScreen = { setSelectedLogoId: vi.fn(), setCapsulePrefs: vi.fn() };
  const { hydrateGoogleDriveOnce } = useDriveSync({ ...p, ...onScreen } as unknown as UseDriveSyncParams);
  expect(await hydrateGoogleDriveOnce('expired')).toBe(false);
  p.setIsSyncingGoogleDrive.mockClear();
  expect(await hydrateGoogleDriveOnce('renewed')).toBe(true);
  for (const setter of [p.showToast, p.setIsSyncingGoogleDrive, p.setChatMessages, onScreen.setSelectedLogoId, onScreen.setCapsulePrefs]) {
    expect(setter).not.toHaveBeenCalled();
  }
});

it('a failed read is retried when the connection returns', async () => {
  h.load.mockResolvedValueOnce(failed).mockResolvedValue({ status: 'not_found' });
  const { drive } = mount();
  await drive.hydrateGoogleDriveOnce();
  win.dispatchEvent(new Event('online'));
  await vi.advanceTimersByTimeAsync(0);
  await vi.dynamicImportSettled();
  expect(h.load).toHaveBeenCalledTimes(2);
  expect(await drive.pushFullCloudBackupImmediately()).toBe(true);
  expect(h.load).toHaveBeenCalledTimes(2);
});

it('revokes queued uploads and passes a live write-gate check when a later read fails', async () => {
  h.load.mockResolvedValueOnce({ status: 'not_found' }).mockResolvedValueOnce(failed);
  let releaseSave!: () => void;
  let capturedCanWrite: (() => boolean) | undefined;
  h.save.mockImplementationOnce(async (_t: string, _b: unknown, canWrite?: () => boolean) => {
    capturedCanWrite = canWrite;
    await new Promise<void>((resolve) => { releaseSave = resolve; });
    return Boolean(canWrite?.());
  });
  const { drive, p } = mount();
  expect(await drive.hydrateGoogleDriveOnce()).toBe(true);

  const pendingPush = drive.pushFullCloudBackupImmediately();
  await vi.advanceTimersByTimeAsync(0);
  await vi.dynamicImportSettled();
  expect(capturedCanWrite?.()).toBe(true);

  expect(await drive.hydrateGoogleDriveOnce()).toBe(false);
  expect(h.cancel).toHaveBeenCalledTimes(1);
  expect(capturedCanWrite?.()).toBe(false);

  releaseSave();
  expect(await pendingPush).toBe(false);
  expect(p.setGoogleDriveSynced).not.toHaveBeenCalled();
  expect(p.showToast).not.toHaveBeenCalled();
});
