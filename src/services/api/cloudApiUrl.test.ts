import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { applyRemoteListsAndHydration, type ApplyRemoteListsCtx } from '../../app/applyRemoteLists';
import type { SyncedRhythmPayload } from '../../firebase/typesAndDefaults';
import { sanitizeUiPrefs } from '../../firebase/habitSanitizers';
import { useBackupActions, type UseBackupActionsParams } from '../../hooks/useBackupActions';
import { DEFAULT_SPIRC_BROKER_URL, getSavedCloudApiUrl, isTrustedCloudApiUrl } from './transport';

vi.mock('react', async (load) => ({
  ...await load<typeof import('react')>(),
  useCallback: (callback: unknown) => callback,
}));

const KEY = 'dayrhythm_cloud_api_url';
const MINE = 'https://mine.tarek13us.workers.dev';
const EVIL = 'https://evil.example';
const data = new Map<string, string>();

beforeEach(() => {
  data.clear();
  data.set(KEY, MINE);
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => { data.set(k, v); },
    removeItem: (k: string) => { data.delete(k); },
  });
  vi.stubGlobal('window', Object.assign(new EventTarget(), { localStorage }));
});
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe('device-only cloudApiUrl', () => {
  it('trusts only https hosts on the DayRhythm workers account', () => {
    expect(isTrustedCloudApiUrl(DEFAULT_SPIRC_BROKER_URL)).toBe(true);
    for (const url of [
      'http://dayrhythm-spirc-broker.tarek13us.workers.dev',
      'https://evil.workers.dev',
      'https://tarek13us.workers.dev.evil.example',
      'https://eviltarek13us.workers.dev',
      'https://mine.tarek13us.workers.dev@evil.example',
      'javascript:alert(1)',
      'not a url',
    ]) expect(isTrustedCloudApiUrl(url), url).toBe(false);
  });

  it('allows localhost only in dev', () => {
    vi.stubEnv('DEV', true);
    expect(isTrustedCloudApiUrl('http://localhost:8787')).toBe(true);
    vi.stubEnv('DEV', false);
    expect(isTrustedCloudApiUrl('http://localhost:8787')).toBe(false);
  });

  it('ignores an untrusted URL already stored by an older sync', () => {
    data.set(KEY, EVIL);
    expect(getSavedCloudApiUrl()).toBe(DEFAULT_SPIRC_BROKER_URL);
    data.set(KEY, `${MINE}/`);
    expect(getSavedCloudApiUrl()).toBe(MINE);
  });

  it('drops the URL from preferences and remote apply leaves the device value', () => {
    expect(sanitizeUiPrefs({ cloudApiUrl: EVIL })).toBeUndefined();
    const ref = <T>(current: T) => ({ current });
    applyRemoteListsAndHydration(
      { uiPrefs: { cloudApiUrl: 'https://other.tarek13us.workers.dev' } } as unknown as SyncedRhythmPayload,
      {
        selectedLogoIdRef: ref(''), capsulePrefsRef: ref({ orientation: 'vertical', size: 'md', soundKey: 'off' }),
        habitsRef: ref([]), medicationsRef: ref([]), setCapsulePrefs: vi.fn(), setMedications: vi.fn(),
        setHabits: vi.fn(), CAPSULE_PREFS_STORAGE_KEY: 'caps',
      } as unknown as ApplyRemoteListsCtx,
    );
    expect(data.get(KEY)).toBe(MINE);
  });

  it('never restores the URL from a backup file or pushes it onward', async () => {
    const push = vi.fn();
    const params = {
      activeTimeZone: 'UTC', lifeProfile: {}, capsulePrefs: {}, hydrationHistory: [], streaks: {}, memories: [],
      creativeActivities: [], medications: [], habits: [], localWriteLockUntilRef: { current: 0 },
      setMedications: vi.fn(), setHabits: vi.fn(), setLifeProfile: vi.fn(), setDeviceSettings: vi.fn(),
      setMemories: vi.fn(), setCreativeActivities: vi.fn(), setStreaks: vi.fn(), setHydrationHistory: vi.fn(),
      setCapsulePrefs: vi.fn(), setSelectedLogoId: vi.fn(), showToast: vi.fn(),
      pushToTasksVaultImmediately: push, pushFullCloudBackupImmediately: push,
    } as unknown as UseBackupActionsParams;
    const result = await useBackupActions(params).handleImportBackupJson(
      JSON.stringify({ app: 'DayRhythm', uiPrefs: { cloudApiUrl: EVIL, selectedLogoId: 'x' } }), 'replace',
    );
    expect(result.ok).toBe(true);
    expect(JSON.stringify(push.mock.calls)).not.toContain('evil.example');
    expect(data.get(KEY)).toBe(MINE);
  });
});
