import type { LiveAlertsLeadMinutes } from './typesAndDefaults';
import { initializeApp, getApps } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  indexedDBLocalPersistence,
  setPersistence,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  disableNetwork,
  doc,
  enableNetwork,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  persistentLocalCache,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  CreativeActivityItem,
  CreativeCadence,
  DynamicHabit,
  DynamicHabitAnchor,
  DynamicHabitStatus,
  LifeProfile,
  MedicationFastingPolicy,
  MedicationItem,
  MemoryCategory,
  MemoryItem,
  PersistedChatMessage,
  PeriodicRitualStatus,
  PhoneBatteryTelemetry,
  PomodoroState,
  QuietModeType,
  SleepStrategy,
  SoundRepeatMap,
  SoundRepeatSetting,
  SurfaceTheme,
  TaskSoundCategory,
  TravelState,
  UiPrefs,
  WorkspaceSyncSignal,
} from '../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE, DEFAULT_MEMORIES } from '../engines/lifeRhythmEngine';
import { DEFAULT_SOUND_REPEATS } from '../engines/audioEngine';

import { DEFAULT_DEVICE_SETTINGS, VALID_LEAD_MINUTES, VALID_QUIET_MODES, VALID_SLEEP_STRATEGIES, VALID_THEMES, type OnePlusDeviceSettings } from './typesAndDefaults';
import { clampFloat, clampInt, sanitizeSoundRepeats, sanitizeWeekdayList } from './fieldSanitizers';
import { DATE_KEY_RE, TIME_24_RE } from './sanitizeShared';
import { safeTimeZone } from '../engines/prayer/browserTimeZone';
import { sanitizePrayerDurations } from '../engines/prayer/prayerWindows';
import { sanitizeVibrateSoundFamilies } from '../utils/vibrateSoundFamilies';
import { profileWaveOneFields } from '../utils/waveOneSyncFields';
export function sanitizeLifeProfile(raw: Partial<LifeProfile> | undefined): LifeProfile {
  const rawStart = String(raw?.workStart24 ?? DEFAULT_LIFE_PROFILE.workStart24).trim();
  const workStart24 = TIME_24_RE.test(rawStart) ? rawStart : '';
  const rawEnd = String(raw?.workEnd24 ?? DEFAULT_LIFE_PROFILE.workEnd24).trim();
  const workEnd24 = TIME_24_RE.test(rawEnd) ? rawEnd : '';

  const strategyRaw = raw?.sleepStrategy;
  const sleepStrategy: SleepStrategy = VALID_SLEEP_STRATEGIES.includes(
    strategyRaw as SleepStrategy
  )
    ? (strategyRaw as SleepStrategy)
    : DEFAULT_LIFE_PROFILE.sleepStrategy;

  const cityName =
    String(raw?.currentCityName ?? DEFAULT_LIFE_PROFILE.currentCityName)
      .trim()
      .slice(0, 100) || DEFAULT_LIFE_PROFILE.currentCityName;
  const timeZone = safeTimeZone(
    String(raw?.currentTimeZone ?? DEFAULT_LIFE_PROFILE.currentTimeZone).trim().slice(0, 64) ||
      DEFAULT_LIFE_PROFILE.currentTimeZone
  );

  const rawOneTimeDate = String(raw?.oneTimeSilenceDateKey ?? '').trim();
  const oneTimeSilenceDateKey = DATE_KEY_RE.test(rawOneTimeDate)
    ? rawOneTimeDate
    : '';
  const rawLowEnergyDate = String(raw?.lowEnergyDateKey ?? '').trim();
  const lowEnergyDateKey = DATE_KEY_RE.test(rawLowEnergyDate)
    ? rawLowEnergyDate
    : '';

  const prayerDurations = sanitizePrayerDurations(raw);
  const dailyWaterTargetMl =
    typeof raw?.dailyWaterTargetMl === 'number' &&
    Number.isFinite(raw.dailyWaterTargetMl) &&
    raw.dailyWaterTargetMl > 0
      ? clampInt(raw.dailyWaterTargetMl, 1000, 8000, 2500)
      // 0 = chosen automatic: kept, so it overwrites an older cloud value.
      : raw?.dailyWaterTargetMl === 0 ? 0 : undefined;

  return {
    ...profileWaveOneFields(raw),
    weightKg: clampFloat(raw?.weightKg, 30, 250, DEFAULT_LIFE_PROFILE.weightKg),
    heightCm: !raw?.heightCm
      ? DEFAULT_LIFE_PROFILE.heightCm
      : clampFloat(raw?.heightCm, 100, 240, DEFAULT_LIFE_PROFILE.heightCm),
    cupSizeMl: clampInt(raw?.cupSizeMl, 100, 1000, DEFAULT_LIFE_PROFILE.cupSizeMl),
    ...(dailyWaterTargetMl !== undefined ? { dailyWaterTargetMl } : {}),
    fastingDays: sanitizeWeekdayList(raw?.fastingDays, DEFAULT_LIFE_PROFILE.fastingDays),
    suhoorLeadMinutes: clampInt(
      raw?.suhoorLeadMinutes,
      10,
      180,
      DEFAULT_LIFE_PROFILE.suhoorLeadMinutes
    ),
    ...(typeof raw?.wakeLeadBeforeFajrMinutes === 'number' && Number.isFinite(raw.wakeLeadBeforeFajrMinutes)
      ? { wakeLeadBeforeFajrMinutes: clampInt(raw.wakeLeadBeforeFajrMinutes, 0, 180, 15) }
      : {}),
    sleepTargetMinutes: clampInt(
      raw?.sleepTargetMinutes,
      180,
      720,
      DEFAULT_LIFE_PROFILE.sleepTargetMinutes
    ),
    enableWakeAlarm:
      typeof raw?.enableWakeAlarm === 'boolean'
        ? raw.enableWakeAlarm
        : DEFAULT_LIFE_PROFILE.enableWakeAlarm ?? true,
    sleepStrategy,
    // Kept whenever stored, defaults included, so a merge write can switch them back.
    ...(raw?.workDayNapPolicy === 'nap_25' || raw?.workDayNapPolicy === 'skip' || raw?.workDayNapPolicy === 'after_work'
      ? { workDayNapPolicy: raw.workDayNapPolicy }
      : {}),
    ...(raw?.sunnahNapMin === 0 || raw?.sunnahNapMin === 20 ? { sunnahNapMin: raw.sunnahNapMin } : {}),
    sleepDebtMinutes: clampInt(
      raw?.sleepDebtMinutes,
      0,
      480,
      DEFAULT_LIFE_PROFILE.sleepDebtMinutes
    ),
    sleepDebtLogDateKey: DATE_KEY_RE.test(
      String(raw?.sleepDebtLogDateKey ?? '').trim()
    )
      ? String(raw?.sleepDebtLogDateKey ?? '').trim()
      : '',
    adhanLeadMinutes: clampInt(
      raw?.adhanLeadMinutes,
      0,
      30,
      DEFAULT_LIFE_PROFILE.adhanLeadMinutes
    ),
    prayerDurations,
    prayerSilenceMinutes: prayerDurations.dhuhr,
    fajrSilenceMinutes: prayerDurations.fajr,
    oneTimeSilenceMinutes: clampInt(raw?.oneTimeSilenceMinutes, 0, 120, 0),
    oneTimeSilenceDateKey,
    lowEnergyDateKey,
    defaultSnoozeMinutes: raw?.defaultSnoozeMinutes === 10 || raw?.defaultSnoozeMinutes === 15 ? raw.defaultSnoozeMinutes : 5,
    soundRepeats: sanitizeSoundRepeats(raw?.soundRepeats),
    vibrateSoundFamilies: sanitizeVibrateSoundFamilies(raw?.vibrateSoundFamilies),
    ringPauseSeconds: (() => {
      const n = Number(raw?.ringPauseSeconds);
      if (!Number.isFinite(n)) return DEFAULT_LIFE_PROFILE.ringPauseSeconds ?? 2;
      return Math.min(6, Math.max(1, Math.round(n * 2) / 2));
    })(),
    careerTrack: String(raw?.careerTrack ?? DEFAULT_LIFE_PROFILE.careerTrack)
      .trim()
      .slice(0, 120),
    workEnabled:
      typeof raw?.workEnabled === 'boolean'
        ? raw.workEnabled
        : DEFAULT_LIFE_PROFILE.workEnabled,
    workStart24,
    workEnd24,
    workDays: sanitizeWeekdayList(raw?.workDays, DEFAULT_LIFE_PROFILE.workDays),
    autoLocationSync:
      typeof raw?.autoLocationSync === 'boolean'
        ? raw.autoLocationSync
        : DEFAULT_LIFE_PROFILE.autoLocationSync,
    currentCityName: cityName,
    currentTimeZone: timeZone,
    currentLat: clampFloat(raw?.currentLat, -90, 90, DEFAULT_LIFE_PROFILE.currentLat),
    currentLng: clampFloat(raw?.currentLng, -180, 180, DEFAULT_LIFE_PROFILE.currentLng),
    ...(raw?.locationSource && ['default', 'gps', 'ip', 'zone'].includes(raw.locationSource)
      ? { locationSource: raw.locationSource }
      : {}),
    priorityOrderAr: String(raw?.priorityOrderAr ?? DEFAULT_LIFE_PROFILE.priorityOrderAr)
      .trim()
      .slice(0, 260),
    personalNotes: String(raw?.personalNotes ?? DEFAULT_LIFE_PROFILE.personalNotes)
      .trim()
      .slice(0, 600),
  };
}

export function sanitizeDeviceSettings(
  raw: Partial<OnePlusDeviceSettings> | undefined
): OnePlusDeviceSettings {
  const leadRaw = raw?.liveAlertsLeadMinutes;
  const lead: LiveAlertsLeadMinutes = VALID_LEAD_MINUTES.includes(
    leadRaw as LiveAlertsLeadMinutes
  )
    ? (leadRaw as LiveAlertsLeadMinutes)
    : DEFAULT_DEVICE_SETTINGS.liveAlertsLeadMinutes;
  const bool = (v: unknown, fb: boolean): boolean => (typeof v === 'boolean' ? v : fb);

  return {
    alertSliderLinked: bool(raw?.alertSliderLinked, DEFAULT_DEVICE_SETTINGS.alertSliderLinked),
    alertSliderEnabled: bool(raw?.alertSliderEnabled, DEFAULT_DEVICE_SETTINGS.alertSliderEnabled ?? true),
    liveAlertsEnabled: bool(raw?.liveAlertsEnabled, DEFAULT_DEVICE_SETTINGS.liveAlertsEnabled),
    liveAlertsLeadMinutes: lead,
    liveAlertsAlwaysOn: bool(raw?.liveAlertsAlwaysOn, DEFAULT_DEVICE_SETTINGS.liveAlertsAlwaysOn ?? false),
    liveAlertsShowCharging: bool(raw?.liveAlertsShowCharging, DEFAULT_DEVICE_SETTINGS.liveAlertsShowCharging ?? true),
    persistentCountdownNotif: bool(raw?.persistentCountdownNotif, DEFAULT_DEVICE_SETTINGS.persistentCountdownNotif ?? true),
    aquaTouchMode: bool(raw?.aquaTouchMode, DEFAULT_DEVICE_SETTINGS.aquaTouchMode),
    ltpoNight1Hz: bool(raw?.ltpoNight1Hz, DEFAULT_DEVICE_SETTINGS.ltpoNight1Hz),
    pocketProtectionEnabled: bool(raw?.pocketProtectionEnabled, DEFAULT_DEVICE_SETTINGS.pocketProtectionEnabled),
  };
}

