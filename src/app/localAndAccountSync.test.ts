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
import { ACCOUNT_UID_STORAGE_KEY, accountSeedPatch } from './accountSeed';
import { applyRemoteAccountExtras } from './applyRemoteAccountExtras';
import { readStoredSunlight, writeStoredSunlight } from './sunlightStore';
import { LANGUAGE_STORAGE_KEY } from '../utils/localOnlyPrefs';
import { SHOW_SYSTEM_EVENTS_STORAGE_KEY, TIMELINE_VIEW_STORAGE_KEY } from '../components/timeline/useTimelineViewMode';
import { CAPSULE_PREFS_STORAGE_KEY } from '../utils/appHelpers/storage';
import { SURFACE_THEME_STORAGE_KEY } from './coreStorage';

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
  appSettings: { sunMode: true, language: 'en', phoneChargeLimitPct: 80 },
  uiPrefs: {
    selectedLogoId: 'a',
    capsuleOrientation: 'vertical',
    capsuleSize: 'lg',
    capsuleSoundKey: 'bell',
    timelineView: 'list',
    showSystemEvents: false,
  },
  quietMode: 'silent_all',
  quietUntilTs: 123,
  dailyCommitmentDays: 4,
  isFridayMode: true,
});

describe('local-only settings', () => {
  it('loads old device-only values once, then ignores them while keeping account-synced UI prefs', () => {
    expect(takeLocalOnlyOnce(oldCloud())).toEqual(oldCloud());
    expect(isLocalOnlyMigrated('deviceSettings')).toBe(true);
    expect(isLocalOnlyMigrated('capsule')).toBe(true);

    const second = takeLocalOnlyOnce(oldCloud());
    expect(second).toHaveProperty('surfaceTheme', 'obsidian');
    expect(second).not.toHaveProperty('deviceSettings');
    expect(second.appSettings).toEqual({ sunMode: true, language: 'en', phoneChargeLimitPct: 80 });
    expect(second.uiPrefs).toEqual({
      selectedLogoId: 'a',
      capsuleSoundKey: 'bell',
      timelineView: 'list',
      showSystemEvents: false,
    });
    // Streaks are still readable.
    expect(second.dailyCommitmentDays).toBe(4);
  });

  it('migrates each value separately, so a partial payload does not close the others', () => {
    takeLocalOnlyOnce({ deviceSettings: { liveAlertsEnabled: false } });
    expect(takeLocalOnlyOnce(oldCloud()).uiPrefs).toHaveProperty('capsuleOrientation', 'vertical');
  });

  it('never writes device-only fields to the cloud, but keeps account UI prefs and Meeting Mode synced', () => {
    const out = toCloudPayload({ ...oldCloud(), streaks: {}, waterTargetDays: 1 });
    expect(out).toEqual({
      surfaceTheme: 'obsidian',
      appSettings: { sunMode: true, language: 'en', phoneChargeLimitPct: 80 },
      uiPrefs: {
        selectedLogoId: 'a',
        capsuleSoundKey: 'bell',
        timelineView: 'list',
        showSystemEvents: false,
      },
      quietMode: 'silent_all',
      quietUntilTs: 123,
    });
    expect(toCloudPayload({ deviceSettings: { liveAlertsEnabled: true }, uiPrefs: { capsuleOrientation: 'horizontal' } })).toEqual({});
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

  it('seeds absent account UI prefs only when attributable to the account, and cloud values win', () => {
    store.set(ACCOUNT_UID_STORAGE_KEY, 'uid-1');
    store.set(SURFACE_THEME_STORAGE_KEY, 'obsidian');
    store.set(LANGUAGE_STORAGE_KEY, 'en');
    store.set('dayrhythm_sun_mode_v1', '1');
    store.set(TIMELINE_VIEW_STORAGE_KEY, 'list');
    store.set(SHOW_SYSTEM_EVENTS_STORAGE_KEY, 'false');
    store.set(CAPSULE_PREFS_STORAGE_KEY, JSON.stringify({ orientation: 'vertical', size: 'lg', soundKey: 'none' }));

    // Different account: must not seed uid-1's local UI prefs.
    const other = accountSeedPatch({}, '2026-12-06', 'uid-2').patch;
    expect(other.surfaceTheme).toBeUndefined();
    expect(other.appSettings).toBeUndefined();
    expect(other.uiPrefs).toBeUndefined();

    // Same account with existing cloud surfaceTheme & language: cloud wins, absent fields seed.
    const same = accountSeedPatch(
      {
        surfaceTheme: 'amoled',
        appSettings: {
          phoneChargeLimitPct: 90,
          smartChargeAlertEnabled: true,
          smartChargeKeepUntilUnplugged: true,
          waterRemindersEnabled: true,
          language: 'ar',
        },
      },
      '2026-12-06',
      'uid-1'
    ).patch;
    expect(same.surfaceTheme).toBeUndefined();
    expect(same.appSettings?.language).toBe('ar');
    expect(same.appSettings?.sunMode).toBe(true);
    expect(same.uiPrefs).toEqual({
      timelineView: 'list',
      showSystemEvents: false,
      capsuleSoundKey: 'none',
    });
  });
});
