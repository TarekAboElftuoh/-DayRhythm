import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  DEFAULT_SUNLIGHT_SETTINGS,
  type CreativeActivityItem,
  type DualStreaks,
  type DynamicHabit,
  type GoogleCalendarEventItem,
  type LifeProfile,
  type MedicationItem,
  type MemoryItem,
  type PeriodicRitualStatus,
  type PomodoroState,
  type QuietModeType,
  type SunlightSettings,
  type SurfaceTheme,
  type TravelState,
  type WeatherHydrationInfo,
} from '../types/dayrhythm';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import { calendarHardBlocks } from '../engines/sunlight/calendarHardBlocks';
import { createAcknowledgedSet } from '../utils/acknowledgedBlocks';
import { gateSunSessions } from '../engines/rhythm/anchorMatrix';
import { registerHabitYearEnv } from '../engines/rhythm/habitYearCheck';
import { profileLocationOf } from '../engines/rhythm/dayContext';
import type { SpecialFastDecisions } from '../utils/specialFastDecisions';
import { isTravelActiveOn } from '../engines/schedule/travelPause';
import type { OnePlusDeviceSettings } from '../firebase/typesAndDefaults';
import { DEFAULT_LOGO_ID, getLogoConceptById, SELECTED_LOGO_STORAGE_KEY } from '../components/logoRegistry';
import type { CapsulePrefs } from '../components/FloatingPiPCapsule';
import { loadSavedCapsulePrefs, loadSavedMemories } from '../utils/appHelpers/storage';
import type { PrayerTimeEntry } from './buildExactAlarms';
import { buildSunlightHardBlocks, recoverySleepBlocks, type MinuteBlock } from '../engines/sunlight/hardBlockShift';
import type { DailyRhythmPlan } from '../types/rhythm/plan';
import {
  computeSunlightSessionsWithCloud,
  sanitizeSunlightSettings,
  SUNLIGHT_SETTINGS_STORAGE_KEY,
} from './sunlightHelpers';
import { lockStartedSunlightSessions } from './sunlightKeys';
import { useMinuteDerived } from './stores/clockStore';
import { readStoredSunlight, SUNLIGHT_REMOTE_EVENT, writeStoredSunlight } from './sunlightStore';
import { emitAccountChange } from '../utils/accountChange';
import { persistedSetter, saveJson } from '../utils/persistedSetter';
import { MEMORIES_STORAGE_KEY } from '../utils/appHelpers/storage';

// Sunlight snooze is gone; the helper still takes offsets, so it gets none.
const NO_SNOOZE = { dateKey: '', offsets: { morning: 0, noon: 0, evening: 0 } };

export const LAST_FIRESTORE_UPDATED_AT_KEY = 'dayrhythm_firestore_updated_at_v1';

export interface UseSunlightAndUiRefsParams {
  todayCairoIso: string;
  prayers: PrayerTimeEntry[];
  weatherInfo: WeatherHydrationInfo | null;
  surfaceTheme: SurfaceTheme;
  quietMode: QuietModeType;
  adhanOverrideSilent: boolean;
  deviceSettings: OnePlusDeviceSettings;
  medications: MedicationItem[];
  creativeActivities: CreativeActivityItem[];
  habits: DynamicHabit[];
  completedOverrides: Record<string, boolean>;
  fastingOverride: 'auto' | 'fasting' | 'normal';
  includeBiweeklyPcCleanup: boolean;
  travelState: TravelState;
  periodicRituals: PeriodicRitualStatus[];
  lifeProfile: LifeProfile;
  dailyRhythmPlan: DailyRhythmPlan;
  calendarEvents: GoogleCalendarEventItem[];
  activeTimeZone: string;
  specialFastDecisions: SpecialFastDecisions;
}

export function useSunlightAndUiRefs(p: UseSunlightAndUiRefsParams) {
  const [sunlightSettings, setSunlightSettings] = useState<SunlightSettings>(() => {
    try {
      const saved = localStorage.getItem(SUNLIGHT_SETTINGS_STORAGE_KEY);
      return saved ? sanitizeSunlightSettings(JSON.parse(saved)) : DEFAULT_SUNLIGHT_SETTINGS;
    } catch {
      return DEFAULT_SUNLIGHT_SETTINGS;
    }
  });

  const handleUpdateSunlightSettings = useCallback((next: SunlightSettings) => {
    const clean = sanitizeSunlightSettings(next);
    const updatedAt = Date.now();
    setSunlightSettings(clean);
    writeStoredSunlight(clean, updatedAt);
    emitAccountChange({ sunlightSettings: clean, sunlightSettingsUpdatedAt: updatedAt });
  }, []);

  useEffect(() => {
    const onRemote = () => {
      const stored = readStoredSunlight();
      if (stored) setSunlightSettings(stored.settings);
    };
    window.addEventListener(SUNLIGHT_REMOTE_EVENT, onRemote);
    return () => window.removeEventListener(SUNLIGHT_REMOTE_EVENT, onRemote);
  }, []);

  const { todayCairoIso, prayers, weatherInfo, travelState, lifeProfile, dailyRhythmPlan, calendarEvents, activeTimeZone } = p;
  const sunlightSessions = useMinuteDerived<ComputedSunlightSession[]>(useCallback((nowMin: number) => {
    const weekday = new Date(`${todayCairoIso}T00:00:00Z`).getUTCDay();
    const { bedtimeMin, wakeMin } = dailyRhythmPlan;
    const sleep: MinuteBlock | null = bedtimeMin === wakeMin ? null : [bedtimeMin, wakeMin];
    const eventBlocks = calendarHardBlocks(calendarEvents, todayCairoIso, activeTimeZone);
    const recovery = recoverySleepBlocks(dailyRhythmPlan);
    const hardBlocks = buildSunlightHardBlocks(prayers, lifeProfile, weekday, sleep, [...eventBlocks, ...recovery]);
    const computed = computeSunlightSessionsWithCloud(
      prayers,
      weatherInfo,
      sunlightSettings,
      nowMin,
      NO_SNOOZE,
      todayCairoIso,
      hardBlocks,
      recovery,
      isTravelActiveOn(travelState, todayCairoIso) ? travelState.location.lat : lifeProfile.currentLat
    );
    const locked = lockStartedSunlightSessions(computed, {
      dateIso: todayCairoIso,
      nowMin,
      offsets: {},
      settings: sunlightSettings,
      anchors: prayers.filter((x) => x.id === 'sunrise' || x.id === 'dhuhr' || x.id === 'maghrib').map((x) => x.adhanMinutes),
      canLock: Boolean(weatherInfo),
    });
    // Sun-linked habits skip whatever the timeline hides.
    return gateSunSessions(locked, {
      enabled: sunlightSettings.enabled,
      deferredByTravel: isTravelActiveOn(travelState, todayCairoIso) && Boolean(travelState.deferredCategories?.includes('sunlight')),
      quietDay: lifeProfile.lowEnergyDateKey === todayCairoIso,
    });
  }, [travelState, prayers, lifeProfile, dailyRhythmPlan, calendarEvents, activeTimeZone, weatherInfo, sunlightSettings, todayCairoIso]));

  // Every habit save path runs its 365-day check against the location and profile in use.
  useEffect(() => {
    registerHabitYearEnv({
      todayIso: p.todayCairoIso, timeZone: p.activeTimeZone, profile: p.lifeProfile, homeLocation: profileLocationOf(p.lifeProfile),
      travelState: p.travelState, sunSettings: sunlightSettings, specialFastDecisions: p.specialFastDecisions,
      live: { prayers: p.prayers, plan: p.dailyRhythmPlan, sunSessions: sunlightSessions },
    });
  }, [p.todayCairoIso, p.activeTimeZone, p.lifeProfile, p.travelState, sunlightSettings, p.prayers, p.dailyRhythmPlan, p.specialFastDecisions, sunlightSessions]);

  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>(() =>
    typeof window !== 'undefined' && 'Notification' in window ? Notification.permission : 'unsupported'
  );
  const firedReminderKeysRef = useRef<Set<string>>(new Set());
  const acknowledgedBlockIdsRef = useRef<Set<string>>(createAcknowledgedSet());

  const [memories, rawSetMemories] = useState<MemoryItem[]>(loadSavedMemories);
  const [setMemories] = useState(() => persistedSetter(rawSetMemories, saveJson(MEMORIES_STORAGE_KEY)));
  const seededDefaultMemoriesRef = useRef(false);
  const [pendingAssistantPrompt, setPendingAssistantPrompt] = useState<string | null>(null);
  const shortcutHandledRef = useRef(false);

  const [streaks, setStreaks] = useState<DualStreaks>({
    dailyCommitmentDays: 0, dailyCommitmentDoneToday: false, waterTargetDays: 0, waterTargetDoneToday: false,
  });

  const [pomodoro, setPomodoro] = useState<PomodoroState>({
    phase: 'focus', presetMinutes: 25, remainingSeconds: 25 * 60, totalSeconds: 25 * 60, isRunning: false, completedCycles: 0,
  });

  const [isTravelModalOpen, setIsTravelModalOpen] = useState(false);
  const [isPomodoroModalOpen, setIsPomodoroModalOpen] = useState(false);
  const [isLogoPickerOpen, setIsLogoPickerOpen] = useState(false);
  const [selectedLogoId, setSelectedLogoId] = useState<string>(() => {
    try { return window.localStorage.getItem(SELECTED_LOGO_STORAGE_KEY) || DEFAULT_LOGO_ID; } catch { return DEFAULT_LOGO_ID; }
  });
  const [capsulePrefs, setCapsulePrefs] = useState<CapsulePrefs>(loadSavedCapsulePrefs);

  const surfaceThemeRef = useRef(p.surfaceTheme); surfaceThemeRef.current = p.surfaceTheme;
  const quietModeRef = useRef(p.quietMode); quietModeRef.current = p.quietMode;
  const adhanOverrideSilentRef = useRef(p.adhanOverrideSilent); adhanOverrideSilentRef.current = p.adhanOverrideSilent;
  const deviceSettingsRef = useRef(p.deviceSettings); deviceSettingsRef.current = p.deviceSettings;
  const medicationsRef = useRef(p.medications); medicationsRef.current = p.medications;
  const creativeActivitiesRef = useRef(p.creativeActivities); creativeActivitiesRef.current = p.creativeActivities;
  const habitsRef = useRef(p.habits); habitsRef.current = p.habits;
  const memoriesRef = useRef(memories); memoriesRef.current = memories;
  const selectedLogoIdRef = useRef(selectedLogoId); selectedLogoIdRef.current = selectedLogoId;
  const capsulePrefsRef = useRef(capsulePrefs); capsulePrefsRef.current = capsulePrefs;
  const completedOverridesRef = useRef(p.completedOverrides); completedOverridesRef.current = p.completedOverrides;
  const fastingOverrideRef = useRef(p.fastingOverride); fastingOverrideRef.current = p.fastingOverride;
  const includeBiweeklyPcCleanupRef = useRef(p.includeBiweeklyPcCleanup); includeBiweeklyPcCleanupRef.current = p.includeBiweeklyPcCleanup;
  const travelStateRef = useRef(p.travelState); travelStateRef.current = p.travelState;
  const pomodoroRef = useRef(pomodoro); pomodoroRef.current = pomodoro;
  const periodicRitualsRef = useRef(p.periodicRituals); periodicRitualsRef.current = p.periodicRituals;

  const lastFirestoreUpdatedAtRef = useRef<number>((() => {
    try {
      const parsed = Number(localStorage.getItem(LAST_FIRESTORE_UPDATED_AT_KEY) || 0);
      return Number.isFinite(parsed) ? parsed : 0;
    } catch { return 0; }
  })());

  const activeBrandLogo = useMemo(() => getLogoConceptById(selectedLogoId), [selectedLogoId]);

  return {
    sunlightSettings, setSunlightSettings, handleUpdateSunlightSettings, sunlightSessions,
    notificationPermission, setNotificationPermission, firedReminderKeysRef,
    acknowledgedBlockIdsRef, memories, setMemories, seededDefaultMemoriesRef,
    pendingAssistantPrompt, setPendingAssistantPrompt,
    shortcutHandledRef, streaks, setStreaks, pomodoro, setPomodoro,
    isTravelModalOpen, setIsTravelModalOpen, 
    isPomodoroModalOpen, setIsPomodoroModalOpen, isLogoPickerOpen, setIsLogoPickerOpen,
    selectedLogoId, setSelectedLogoId, capsulePrefs, setCapsulePrefs,
    surfaceThemeRef, quietModeRef, adhanOverrideSilentRef, deviceSettingsRef,
    medicationsRef, creativeActivitiesRef, habitsRef, memoriesRef, selectedLogoIdRef,
    capsulePrefsRef, completedOverridesRef, fastingOverrideRef,
    includeBiweeklyPcCleanupRef, travelStateRef, pomodoroRef, periodicRitualsRef,
    lastFirestoreUpdatedAtRef, activeBrandLogo,
  };
}
