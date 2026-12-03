import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isLocalOnlyMigrated,
  takeLocalOnlyOnce,
  toCloudPayload,
} from '../utils/localOnlyPrefs';
import {
  COMPLETED_STORAGE_KEY, completedCloudCleanup, completedKey, isDoneOn, loadCompleted, saveCompleted, todayStamp,
} from '../utils/completedStore';
import { loadSpecialFastDecisions, saveSpecialFastDecision } from '../utils/specialFastDecisions';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../types/dayrhythm';
import { sanitizeRhythmPayload } from '../firebase/habitSanitizers';
import type { SyncedRhythmPayload } from '../firebase';
import { accountSeedPatch } from './accountSeed';
import { applyRemoteAccountExtras } from './applyRemoteAccountExtras';
import { readStoredSunlight, writeStoredSunlight } from './sunlightStore';

vi.mock('../firebase/core', () => ({ auth: { currentUser: null }, db: {} }));

let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  });
  vi.stubGlobal('window', { dispatchEvent: () => true });
});

const oldCloud = () => ({
  surfaceTheme: 'obsidian',
  deviceSettings: { liveAlertsEnabled: false },
  appSettings: { sunMode: true, phoneChargeLimitPct: 80 },
  uiPrefs: { selectedLogoId: 'a', capsuleOrientation: 'vertical', capsuleSize: 'lg' },
  quietMode: 'silent_all',
  quietUntilTs: 123,
  dailyCommitmentDays: 4,
  isFridayMode: true,
});

describe('local-only settings', () => {
  it('loads old cloud values once, then ignores them', () => {
    expect(takeLocalOnlyOnce(oldCloud())).toEqual(oldCloud());
    expect(isLocalOnlyMigrated('surfaceTheme')).toBe(true);

    const second = takeLocalOnlyOnce(oldCloud());
    expect(second).not.toHaveProperty('surfaceTheme');
    expect(second).not.toHaveProperty('deviceSettings');
    expect(second.appSettings).toEqual({ phoneChargeLimitPct: 80 });
    expect(second.uiPrefs).toEqual({ selectedLogoId: 'a' });
    // Streaks are still readable.
    expect(second.dailyCommitmentDays).toBe(4);
  });

  it('migrates each value separately, so a partial payload does not close the others', () => {
    takeLocalOnlyOnce({ surfaceTheme: 'amoled' });
    expect(takeLocalOnlyOnce(oldCloud()).appSettings).toHaveProperty('sunMode', true);
  });

  it('never writes them to the cloud, but keeps Meeting Mode synced', () => {
    const out = toCloudPayload({ ...oldCloud(), streaks: {}, waterTargetDays: 1 });
    expect(out).toEqual({
      appSettings: { phoneChargeLimitPct: 80 },
      uiPrefs: { selectedLogoId: 'a' },
      quietMode: 'silent_all',
      quietUntilTs: 123,
    });
    expect(toCloudPayload({ appSettings: { sunMode: false }, surfaceTheme: 'amoled' })).toEqual({});
  });

  it('does not invent them when sanitizing a payload without them', () => {
    const clean = sanitizeRhythmPayload({ hydrationDateKey: '2026-12-03' } as SyncedRhythmPayload);
    expect(clean).not.toHaveProperty('surfaceTheme');
    expect(clean).not.toHaveProperty('deviceSettings');
    expect(clean).not.toHaveProperty('dailyCommitmentDays');
  });
});

describe('account-synced values', () => {
  const ctx = () => ({ completedOverridesRef: { current: {} }, setCompletedOverrides: vi.fn() });

  it('special-fast answers and sunlight settings survive a cloud round trip', () => {
    saveSpecialFastDecision('2026-05-26', 'fasting');
    const sunlight = { ...DEFAULT_SUNLIGHT_SETTINGS, leadMinutes: 7 };
    writeStoredSunlight(sunlight, 1000);

    const cloud = JSON.parse(JSON.stringify(
      sanitizeRhythmPayload(accountSeedPatch({}).patch as unknown as SyncedRhythmPayload)
    )) as SyncedRhythmPayload;
    store.clear(); // a second device
    applyRemoteAccountExtras(cloud, ctx());

    expect(loadSpecialFastDecisions()).toEqual({ '2026-05-26': 'fasting' });
    expect(readStoredSunlight()).toEqual({ settings: sunlight, updatedAt: 1000 });
  });

  it('keeps the newer sunlight edit and local-only answers', () => {
    writeStoredSunlight({ ...DEFAULT_SUNLIGHT_SETTINGS, leadMinutes: 3 }, 2000);
    saveSpecialFastDecision('2026-06-25', 'normal');
    applyRemoteAccountExtras(
      {
        sunlightSettings: { ...DEFAULT_SUNLIGHT_SETTINGS, leadMinutes: 9 },
        sunlightSettingsUpdatedAt: 1000,
        specialFastDecisions: { '2026-05-26': 'fasting' },
      } as unknown as SyncedRhythmPayload,
      ctx()
    );
    expect(readStoredSunlight()?.settings.leadMinutes).toBe(3);
    expect(loadSpecialFastDecisions()).toEqual({ '2026-05-26': 'fasting', '2026-06-25': 'normal' });
  });

  it('ticks a prayer for that day only and prunes entries older than 14 days', () => {
    saveCompleted({ [completedKey('2026-12-03', 'prayer_fajr')]: true }, '2026-12-03');
    expect(isDoneOn(loadCompleted('2026-12-03'), '2026-12-03', 'prayer_fajr')).toBe(true);
    expect(isDoneOn(loadCompleted('2026-12-04'), '2026-12-04', 'prayer_fajr')).toBeUndefined();
    expect(loadCompleted('2026-12-17')).toEqual({ '2026-12-03:prayer_fajr': true });
    expect(loadCompleted('2026-12-18')).toEqual({});
  });

  it('ignores undated legacy entries', () => {
    store.set(COMPLETED_STORAGE_KEY, JSON.stringify({ map: { prayer_fajr: true }, dates: { prayer_fajr: todayStamp() } }));
    expect(loadCompleted()).toEqual({});
  });

  it('keeps offline completions when the account state arrives', () => {
    const offline = completedKey(todayStamp(), 'offline');
    const shared = completedKey(todayStamp(), 'shared');
    saveCompleted({ [offline]: true, [shared]: true });
    const c = ctx();
    applyRemoteAccountExtras({ completedOverrides: { [shared]: false } } as unknown as SyncedRhythmPayload, c);
    expect(c.setCompletedOverrides).toHaveBeenCalledWith({ [offline]: true, [shared]: false });
  });

  it('lists expired and undated cloud items for deletion', () => {
    expect(
      completedCloudCleanup({ '2026-11-01:a': true, '2026-12-01:b': true, undated: true }, '2026-12-03')
    ).toEqual(['2026-11-01:a', 'undated']);
  });
});
