import { useCallback, useEffect, useRef, useState } from 'react';
import { FRIDAY_WEEKDAY } from '../engines/prayer/prayerWindows';
import type React from 'react';
import { flushSync } from 'react-dom';
import type {
  ActiveTab,
  AppLanguage,
  BatteryGuardState,
  CalendarTombstone,
  CreativeActivityItem,
  DailyRhythmPlan,
  DynamicHabit,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  PhoneBatteryTelemetry,
  ScheduleBlock,
} from '../types/dayrhythm';
import type { AppSyncSettings } from '../firebase/typesAndDefaults';
import { sendEntity } from '../services/spircClient';
import { scheduleAfterPaint } from './themeSwitch';
import type { TasksVaultPayload } from '../types/appTypes';
import type { UserSettingsPayload } from '../services/cloudState/types';
import { DEFAULT_TZ, calculateEgyptianPrayerTimes, getWeekdayInTimeZone, HOME_LOCATION } from '../engines/prayerEngine';
import { buildBaseSchedule } from '../engines/scheduleEngine';
import { loadSavedMedications, MEDS_STORAGE_KEY } from '../hooks/medications/storage';
import { buildInitialHydrationHistory, rollOverHydrationHistoryIfNeeded, syncTodayHydration } from '../utils/appHelpers/hydration';
import { INITIAL_TOMBSTONES } from '../utils/appHelpers/misc';
import { CREATIVE_STORAGE_KEY, HABITS_STORAGE_KEY, loadSavedCreativeActivities, loadSavedHabits, SMART_CHARGE_KEEP_KEY, STORAGE_KEY, WATER_REMINDER_STORAGE_KEY } from '../utils/appHelpers/storage';
import { readMigratedStorageBundle } from './useCoreStates';
import { persistedSetter, saveFlag, saveJson, writeStorage } from '../utils/persistedSetter';

export interface UseHydrationAndBatteryStatesParams {
  lifeProfile: LifeProfile;
  activeTimeZone: string;
  todayCairoIso?: string;
  dailyRhythmPlan: DailyRhythmPlan;
  includePrayerAnchors: boolean;
  language?: AppLanguage;
  localWriteLockUntilRef: React.MutableRefObject<number>;
  saveCloudUserSettingsRef: React.MutableRefObject<(patch?: Partial<UserSettingsPayload>) => Promise<void>>;
  pushToTasksVaultRef: React.MutableRefObject<(patch?: Partial<TasksVaultPayload>) => Promise<void>>;
  setActiveTab: React.Dispatch<React.SetStateAction<ActiveTab>>;
  setIncludePrayerAnchors: React.Dispatch<React.SetStateAction<boolean>>;
  setLanguageLocal?: React.Dispatch<React.SetStateAction<AppLanguage>>;
}

export function useHydrationAndBatteryStates(p: UseHydrationAndBatteryStatesParams) {
  const [offlineBlocks, setOfflineBlocks] = useState<ScheduleBlock[]>(() =>
    buildBaseSchedule('normal', calculateEgyptianPrayerTimes(HOME_LOCATION), {
      isFriday: getWeekdayInTimeZone(p.activeTimeZone) === FRIDAY_WEEKDAY,
      includeBiweeklyPcCleanup: true,
      weekday: getWeekdayInTimeZone(p.activeTimeZone),
      prayerProfile: p.lifeProfile,
    })
  );
  const [lastDeletedBlock, setLastDeletedBlock] = useState<ScheduleBlock | null>(null);
  const [shakeUndoSecondsLeft, setShakeUndoSecondsLeft] = useState<number>(0);
  const [toastMessage, setToastMessage] = useState<string>('');
  const [toastTone, setToastTone] = useState<'success' | 'error' | 'warning' | 'info'>('info');
  const [tombstones, setTombstones] = useState<CalendarTombstone[]>(INITIAL_TOMBSTONES);

  const [batteryGuard, setBatteryGuard] = useState<BatteryGuardState>(() => {
    let initialBypass: 80 | 90 | null = 90;
    try {
      const savedBypass = localStorage.getItem('dayrhythm_bypass_limit_v1');
      if (savedBypass === 'off' || savedBypass === 'null') initialBypass = null;
      else if (savedBypass !== null) {
        const parsed = Number(savedBypass);
        if (Number.isFinite(parsed) && parsed >= 60 && parsed <= 100) initialBypass = parsed <= 80 ? 80 : 90;
      }
    } catch { /* ignore */ }
    return {
      levelPct: 78,
      cableConnected: true,
      bypassChargingLimitPct: initialBypass,
      eveningTimeSimMin: 20 * 60 + 45,
      pcAlertActive: false,
      autoSilencedByDisconnect: false,
      bedtimeGuardTriggered: false,
    };
  });

  const [phoneChargeLimitPct, setPhoneChargeLimitPct] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('dayrhythm_phone_charge_limit'));
      if (Number.isFinite(saved) && saved >= 50 && saved <= 100) return Math.round(saved);
      const savedBypass = Number(localStorage.getItem('dayrhythm_bypass_limit_v1'));
      if (Number.isFinite(savedBypass) && savedBypass >= 50 && savedBypass <= 100) return Math.round(savedBypass);
      const migrated = readMigratedStorageBundle();
      if (migrated) return migrated.phoneChargeLimitPct;
    } catch { /* ignore */ }
    return 90;
  });

  const [phoneBattery, setPhoneBattery] = useState<PhoneBatteryTelemetry | null>(null);
  const [phoneChargeAlertDismissed, setPhoneChargeAlertDismissed] = useState(false);
  const [smartChargeAudioActive, setSmartChargeAudioActive] = useState(false);
  const [smartChargeAlertEnabled, setSmartChargeAlertEnabled] = useState<boolean>(() => {
    try { if (localStorage.getItem('dayrhythm_smart_charge_alert_enabled') === 'false') return false; } catch { /* ignore */ }
    return true;
  });
  const [smartChargeKeepUntilUnplugged, setSmartChargeKeepUntilUnplugged] = useState<boolean>(() => {
    try { if (localStorage.getItem(SMART_CHARGE_KEEP_KEY) === 'false') return false; } catch { /* ignore */ }
    return true;
  });
  const phoneChargeNotifiedCycleRef = useRef<boolean>(false);
  const phoneChargeLimitRef = useRef<number>(phoneChargeLimitPct);
  phoneChargeLimitRef.current = phoneChargeLimitPct;

  const handleSelectTab = useCallback((tab: ActiveTab) => {
    if (tab === 'assistant') {
      flushSync(() => { p.setActiveTab('assistant'); });
      window.dispatchEvent(new CustomEvent('dayrhythm:focus-chat'));
      window.requestAnimationFrame(() => window.dispatchEvent(new CustomEvent('dayrhythm:focus-chat')));
      return;
    }
    p.setActiveTab(tab);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const targetCups = p.dailyRhythmPlan.hydrationSlots.length || p.dailyRhythmPlan.activeTargetCups;
  const [hydrationHistory, setHydrationHistory] = useState<HydrationDayLog[]>(() => {
    const initialTz = p.activeTimeZone || p.lifeProfile.currentTimeZone || DEFAULT_TZ;
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed.hydrationHistory) && parsed.hydrationHistory.length === 7) {
          return rollOverHydrationHistoryIfNeeded(parsed.hydrationHistory, targetCups, initialTz);
        }
      }
    } catch { /* ignore */ }
    return buildInitialHydrationHistory(targetCups, initialTz);
  });

  const hydrationHistoryRef = useRef<HydrationDayLog[]>(hydrationHistory);
  hydrationHistoryRef.current = hydrationHistory;

  // Day rollover and the plan's target for today; past days stay as they were.
  useEffect(() => {
    const tz = p.activeTimeZone || p.lifeProfile.currentTimeZone || DEFAULT_TZ;
    const sync = () => setHydrationHistory((prev) => syncTodayHydration(prev, targetCups, tz));
    sync();
    const timerId = window.setInterval(sync, 60_000);
    return () => window.clearInterval(timerId);
  }, [p.activeTimeZone, p.todayCairoIso, p.lifeProfile.currentTimeZone, targetCups]);

  const [medications, rawSetMedications] = useState<MedicationItem[]>(loadSavedMedications);
  const [setMedications] = useState(() => persistedSetter(rawSetMedications, saveJson(MEDS_STORAGE_KEY)));
  const seededDefaultMedRef = useRef(false);
  const [creativeActivities, rawSetCreativeActivities] = useState<CreativeActivityItem[]>(loadSavedCreativeActivities);
  const [setCreativeActivities] = useState(() => persistedSetter(rawSetCreativeActivities, saveJson(CREATIVE_STORAGE_KEY)));
  const seededDefaultCreativeRef = useRef(false);
  const [habits, rawSetHabits] = useState<DynamicHabit[]>(loadSavedHabits);
  const [setHabits] = useState(() => persistedSetter(rawSetHabits, saveJson(HABITS_STORAGE_KEY)));

  const [waterRemindersEnabled, rawSetWaterRemindersEnabled] = useState<boolean>(() => {
    try { if (localStorage.getItem(WATER_REMINDER_STORAGE_KEY) === 'false') return false; } catch { /* ignore */ }
    return true;
  });

  const [setWaterRemindersEnabled] = useState(() =>
    persistedSetter<boolean>(rawSetWaterRemindersEnabled, (v) => writeStorage(WATER_REMINDER_STORAGE_KEY, String(v))));

  const [sunMode, rawSetSunMode] = useState<boolean>(() => {
    try { return localStorage.getItem('dayrhythm_sun_mode_v1') === '1'; } catch { return false; }
  });
  // Covers both the local toggle and a remote theme change.
  const [setSunMode] = useState(() => persistedSetter(rawSetSunMode, saveFlag('dayrhythm_sun_mode_v1')));
  const [themeWaveDirection, setThemeWaveDirection] = useState<'sun' | 'night' | null>(null);
  const themeWaveTimerRef = useRef<number | null>(null);

  const appSettingsRef = useRef<AppSyncSettings>({
    phoneChargeLimitPct, smartChargeAlertEnabled, smartChargeKeepUntilUnplugged,
    waterRemindersEnabled, sunMode, language: p.language, includePrayerAnchors: p.includePrayerAnchors,
  });
  appSettingsRef.current = {
    phoneChargeLimitPct, smartChargeAlertEnabled, smartChargeKeepUntilUnplugged,
    waterRemindersEnabled, sunMode, language: p.language, includePrayerAnchors: p.includePrayerAnchors,
  };

  const updateAppSettings = useCallback((patch: Partial<AppSyncSettings>) => {
    const prev = appSettingsRef.current;
    const next: AppSyncSettings = { ...prev, ...patch };
    appSettingsRef.current = next;

    if (typeof patch.phoneChargeLimitPct === 'number') {
      const clamped = Math.max(50, Math.min(100, Math.round(patch.phoneChargeLimitPct)));
      next.phoneChargeLimitPct = clamped;
      setPhoneChargeLimitPct(clamped);
      phoneChargeLimitRef.current = clamped;
      try { localStorage.setItem('dayrhythm_phone_charge_limit', String(clamped)); } catch { /* ignore */ }
    }
    if (typeof patch.smartChargeAlertEnabled === 'boolean') {
      setSmartChargeAlertEnabled(patch.smartChargeAlertEnabled);
      try { localStorage.setItem('dayrhythm_smart_charge_alert_enabled', String(patch.smartChargeAlertEnabled)); } catch { /* ignore */ }
    }
    if (typeof patch.smartChargeKeepUntilUnplugged === 'boolean') {
      setSmartChargeKeepUntilUnplugged(patch.smartChargeKeepUntilUnplugged);
      try { localStorage.setItem(SMART_CHARGE_KEEP_KEY, String(patch.smartChargeKeepUntilUnplugged)); } catch { /* ignore */ }
    }
    if (typeof patch.waterRemindersEnabled === 'boolean') {
      setWaterRemindersEnabled(patch.waterRemindersEnabled);
      try { localStorage.setItem(WATER_REMINDER_STORAGE_KEY, String(patch.waterRemindersEnabled)); } catch { /* ignore */ }
    }
    if (typeof patch.sunMode === 'boolean') {
      setSunMode(patch.sunMode);
      try { localStorage.setItem('dayrhythm_sun_mode_v1', patch.sunMode ? '1' : '0'); } catch { /* ignore */ }
    }
    if (patch.language === 'ar' || patch.language === 'en') {
      p.setLanguageLocal?.(patch.language);
    }
    if (typeof patch.includePrayerAnchors === 'boolean') {
      p.setIncludePrayerAnchors(patch.includePrayerAnchors);
      try { localStorage.setItem('dayrhythm_include_prayer_anchors', String(patch.includePrayerAnchors)); } catch { /* ignore */ }
    }
    const publish = () => {
      p.localWriteLockUntilRef.current = Date.now() + 3000;
      sendEntity('setting', 'appSettings', { value: next });
      void p.saveCloudUserSettingsRef.current({ appSettings: next });
    };
    const isThemeOnlyPatch = typeof patch.sunMode === 'boolean' && Object.keys(patch).length === 1;
    if (isThemeOnlyPatch) scheduleAfterPaint(publish);
    else publish();
    return next;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const onLanguageChanged = (ev: Event) => {
      const next = (ev as CustomEvent<AppLanguage>).detail;
      if (next === 'ar' || next === 'en') updateAppSettings({ language: next });
    };
    window.addEventListener('dayrhythm:language-changed', onLanguageChanged);
    return () => window.removeEventListener('dayrhythm:language-changed', onLanguageChanged);
  }, [updateAppSettings]);

  const handleToggleIncludePrayerAnchors = useCallback(() => {
    updateAppSettings({ includePrayerAnchors: !appSettingsRef.current.includePrayerAnchors });
  }, [updateAppSettings]);

  return {
    offlineBlocks, setOfflineBlocks, lastDeletedBlock, setLastDeletedBlock,
    shakeUndoSecondsLeft, setShakeUndoSecondsLeft, toastMessage, setToastMessage,
    toastTone, setToastTone,
    tombstones, setTombstones, batteryGuard, setBatteryGuard,
    phoneChargeLimitPct, setPhoneChargeLimitPct, phoneBattery, setPhoneBattery,
    phoneChargeAlertDismissed, setPhoneChargeAlertDismissed, smartChargeAudioActive, setSmartChargeAudioActive,
    smartChargeAlertEnabled, setSmartChargeAlertEnabled, smartChargeKeepUntilUnplugged, setSmartChargeKeepUntilUnplugged,
    phoneChargeNotifiedCycleRef, phoneChargeLimitRef, handleSelectTab, targetCups,
    hydrationHistory, setHydrationHistory, hydrationHistoryRef, medications, setMedications,
    seededDefaultMedRef, creativeActivities, setCreativeActivities, seededDefaultCreativeRef,
    habits, setHabits, waterRemindersEnabled, setWaterRemindersEnabled, sunMode, setSunMode,
    themeWaveDirection, setThemeWaveDirection, themeWaveTimerRef, appSettingsRef,
    updateAppSettings, handleToggleIncludePrayerAnchors,
  };
}
