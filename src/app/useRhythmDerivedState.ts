import { useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import type {
  DayMode,
  GmailDigestItem,
  GoogleCalendarEventItem,
  GoogleCalendarInfo,
  GoogleTaskItem,
  GoogleTaskList,
  LifeProfile,
  PersistedChatMessage,
  QuietModeType,
  TodayCalendarMeta,
  TomorrowAlertInfo,
  TravelState,
  WeatherHydrationInfo,
} from '../types/dayrhythm';
import { DEFAULT_SUNLIGHT_SETTINGS } from '../types/dayrhythm';
import { sunGateFrom } from '../engines/rhythm/sleepSolver/buildDayAnchors';
import { calendarHardBlocks } from '../engines/sunlight/calendarHardBlocks';
import { readStoredSunlight } from './sunlightStore';
import type { TasksVaultPayload } from '../types/appTypes';
import type { UserSettingsPayload } from '../services/cloudStateService';
import { computeDailyRhythmPlan } from '../engines/lifeRhythmEngine';
import {
  calculateEgyptianPrayerTimes,
  getDateIsoInTimeZone,
  getSpecialFastDay,
  getTimeZoneUtcOffsetHours,
  getTodayCalendarMeta,
  getWeekdayInTimeZone,
} from '../engines/prayerEngine';
import { fetchOpenMeteoWeather, loadCachedWeather } from '../engines/weatherEngine';
import { loadSavedChats } from '../utils/appHelpers';
import { computeTomorrowAlert } from './computeTomorrowAlert';
import {
  loadSpecialFastDecisions,
  SPECIAL_FAST_DECISION_EVENT,
} from '../utils/specialFastDecisions';
import { loadCompleted, saveCompleted } from '../utils/completedStore';
import { sanitizeLifeProfile } from './sanitizers';
import { useActiveSanctuary } from './useActiveSanctuary';
import { useDayTasks } from '../components/dashboard/useDayTasks';
import { selectTimedDayTasksToday } from '../engines/rhythm/dayTaskTimeline';
import { weekdayOfIso } from '../engines/prayer/prayerWindows';

export interface UseRhythmDerivedStateParams {
  lifeProfile: LifeProfile;
  travelState: TravelState;
  needsAuth: boolean;
  nowTickMin: number;
  fastingOverride: 'auto' | 'fasting' | 'normal';
  quietMode: QuietModeType;
  dayMode: DayMode;
  wasInPrayerSanctuaryRef: React.MutableRefObject<boolean>;
  localWriteLockUntilRef: React.MutableRefObject<number>;
  lastScheduledAlarmsJsonRef: React.MutableRefObject<string>;
  lastSyncedCloudAlarmsJsonRef: React.MutableRefObject<string>;
  saveCloudUserSettingsRef: React.MutableRefObject<(patch?: Partial<UserSettingsPayload>) => Promise<void>>;
  pushToTasksVaultRef: React.MutableRefObject<(patch?: Partial<TasksVaultPayload>) => Promise<void>>;
  updateLifeProfileLocal: (updater: (prev: LifeProfile) => LifeProfile) => LifeProfile;
}

export function useRhythmDerivedState(p: UseRhythmDerivedStateParams) {
  const [calendarList, setCalendarList] = useState<GoogleCalendarInfo[]>([]);
  const [calendarEvents, setCalendarEvents] = useState<GoogleCalendarEventItem[]>([]);
  const recentlyCreatedEventIdsRef = useRef<Set<string>>(new Set());
  const [loadingEvents, setLoadingEvents] = useState(false);

  const [googleTaskLists, setGoogleTaskLists] = useState<GoogleTaskList[]>([]);
  const [googleTasks, setGoogleTasks] = useState<GoogleTaskItem[]>([]);
  const recentlyCreatedTaskIdsRef = useRef<Set<string>>(new Set());
  const [loadingTasks, setLoadingTasks] = useState(false);

  const [weatherInfo, setWeatherInfo] = useState<WeatherHydrationInfo | null>(loadCachedWeather);
  const [gmailDigest, setGmailDigest] = useState<GmailDigestItem[]>([]);
  const [gmailScannedCount, setGmailScannedCount] = useState<number>(0);
  const [loadingGmail, setLoadingGmail] = useState(false);
  const [gmailNeedsReauth, setGmailNeedsReauth] = useState(false);
  const [gmailError, setGmailError] = useState('');
  const [chatMessages, setChatMessages] = useState<PersistedChatMessage[]>(loadSavedChats);

  const [includePrayerAnchors, setIncludePrayerAnchors] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem('dayrhythm_include_prayer_anchors');
      if (saved !== null) return saved === 'true';
    } catch { /* ignore */ }
    return true;
  });
  const [useOfflineDemo, setUseOfflineDemo] = useState<boolean>(false);
  const [completedOverrides, setCompletedOverrides] = useState<Record<string, boolean>>(() => loadCompleted());
  useEffect(() => { saveCompleted(completedOverrides); }, [completedOverrides]);

  const profileLocation = useMemo(
    () => ({
      id: 'profile_loc',
      nameAr: p.lifeProfile.currentCityName,
      nameEn: p.lifeProfile.currentCityName,
      lat: p.lifeProfile.currentLat,
      lng: p.lifeProfile.currentLng,
      tzOffsetHours: getTimeZoneUtcOffsetHours(p.lifeProfile.currentTimeZone),
      timeZone: p.lifeProfile.currentTimeZone,
    }),
    [p.lifeProfile]
  );

  const activeLocation = p.travelState.active ? p.travelState.location : profileLocation;
  const activeTimeZone = useMemo(() => {
    const browserTz = typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : 'Africa/Cairo';
    return activeLocation.timeZone || p.lifeProfile.currentTimeZone || browserTz || 'Africa/Cairo';
  }, [activeLocation.timeZone, p.lifeProfile.currentTimeZone]);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const todayCairoIso = useMemo(() => getDateIsoInTimeZone(activeTimeZone), [activeTimeZone, p.nowTickMin]);

  const weatherDayRef = useRef('');
  useEffect(() => {
    if (p.needsAuth) return;
    let cancelled = false;
    // A new date must not reuse yesterday's cached max temperature.
    const forceRefresh = weatherDayRef.current !== '' && weatherDayRef.current !== todayCairoIso;
    weatherDayRef.current = todayCairoIso;
    void fetchOpenMeteoWeather(activeLocation.lat, activeLocation.lng, { forceRefresh }).then((info) => {
      if (!cancelled && info) setWeatherInfo(info);
    });
    return () => { cancelled = true; };
  }, [p.needsAuth, activeLocation.lat, activeLocation.lng, todayCairoIso]);

  // Single app-wide DayTasks instance: one Firestore listener + one rollover writer.
  const dayTasks = useDayTasks(todayCairoIso);
  const timedDayTasks = useMemo(
    () => selectTimedDayTasksToday(dayTasks.tasks, todayCairoIso),
    [dayTasks.tasks, todayCairoIso]
  );

  const prayers = useMemo(
    () => calculateEgyptianPrayerTimes(activeLocation, new Date(), p.lifeProfile.adhanLeadMinutes),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeLocation, p.lifeProfile.adhanLeadMinutes, todayCairoIso]
  );

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const todayCalendarMeta: TodayCalendarMeta = useMemo(() => getTodayCalendarMeta(activeTimeZone), [activeTimeZone, todayCairoIso]);

  const tomorrowInfo = useMemo(() => {
    const tz = activeLocation.timeZone ?? p.lifeProfile.currentTimeZone ?? 'Africa/Cairo';
    const todayW = weekdayOfIso(todayCairoIso) ?? getWeekdayInTimeZone(tz);
    const base = new Date(`${todayCairoIso}T12:00:00Z`);
    const nextIso = Number.isNaN(base.getTime()) ? '' : new Date(base.getTime() + 86_400_000).toISOString().slice(0, 10);
    return { todayW, tomorrowW: weekdayOfIso(nextIso) ?? (todayW + 1) % 7, tomorrowIso: nextIso };
  }, [activeLocation.timeZone, p.lifeProfile.currentTimeZone, todayCairoIso]);

  const [specialFastDecisions, setSpecialFastDecisions] = useState(loadSpecialFastDecisions);
  useEffect(() => {
    const sync = () => setSpecialFastDecisions(loadSpecialFastDecisions());
    window.addEventListener(SPECIAL_FAST_DECISION_EVENT, sync);
    return () => window.removeEventListener(SPECIAL_FAST_DECISION_EVENT, sync);
  }, []);

  // Ramadan is automatic; Arafah/Ashura count only after the user answered "yes" for that date.
  const resolveSpecialFast = (iso: string) => {
    const d = getSpecialFastDay(iso, activeTimeZone);
    if (!d) return null;
    if (d.id === 'ramadan') return d;
    return specialFastDecisions[iso] === 'fasting' ? d : null;
  };
  const specialFastToday = useMemo(
    () => resolveSpecialFast(todayCairoIso),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [todayCairoIso, activeTimeZone, specialFastDecisions]
  );
  const specialFastTomorrow = useMemo(
    () => resolveSpecialFast(tomorrowInfo.tomorrowIso),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tomorrowInfo.tomorrowIso, activeTimeZone, specialFastDecisions]
  );
  // A "no" for today's Arafah/Ashura wins over weekly fasting days (explicit normal day).
  const effectiveFastingOverride =
    specialFastDecisions[todayCairoIso] === 'normal' ? 'normal' : p.fastingOverride;

  // Sleep context: neighbor days' prayers, fixed events and the sun sessions to leave room for.
  const neighborPrayers = useMemo(() => {
    const on = (days: number) => calculateEgyptianPrayerTimes(
      activeLocation, new Date(Date.parse(`${todayCairoIso}T12:00:00Z`) + days * 86_400_000), p.lifeProfile.adhanLeadMinutes
    );
    return { yesterday: on(-1), tomorrow: on(1) };
  }, [activeLocation, p.lifeProfile.adhanLeadMinutes, todayCairoIso]);
  const todayBusy = useMemo(
    () => calendarHardBlocks(calendarEvents, todayCairoIso, activeTimeZone),
    [calendarEvents, todayCairoIso, activeTimeZone]
  );
  // Read on every render: a settings change re-renders the app after storage is written.
  const sunGate = p.travelState.active && p.travelState.deferredCategories?.includes('sunlight')
    ? undefined
    : sunGateFrom(readStoredSunlight()?.settings ?? DEFAULT_SUNLIGHT_SETTINGS);

  const dailyRhythmPlan = useMemo(
    () =>
      computeDailyRhythmPlan(p.lifeProfile, prayers, {
        todayWeekday: tomorrowInfo.todayW,
        tomorrowWeekday: tomorrowInfo.tomorrowW,
        todayIso: todayCairoIso,
        tomorrowIso: tomorrowInfo.tomorrowIso,
        timeZone: activeTimeZone,
        fastingOverride: effectiveFastingOverride,
        heatBonusMl: weatherInfo?.heatBonusMl ?? 0,
        specialFastTodayAr: specialFastToday?.nameAr ?? null,
        specialFastTomorrowAr: specialFastTomorrow?.nameAr ?? null,
        yesterdayPrayers: neighborPrayers.yesterday,
        tomorrowPrayers: neighborPrayers.tomorrow,
        extraBusy: todayBusy,
        sunGate,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      tomorrowInfo.todayW, tomorrowInfo.tomorrowW, todayCairoIso, tomorrowInfo.tomorrowIso,
      activeTimeZone, effectiveFastingOverride, p.lifeProfile, prayers, weatherInfo?.heatBonusMl,
      specialFastToday, specialFastTomorrow, neighborPrayers, todayBusy, sunGate?.morningMin, sunGate?.noon,
    ]
  );

  const tomorrowAlert: TomorrowAlertInfo | null = useMemo(
    () => computeTomorrowAlert(calendarEvents, tomorrowInfo.tomorrowIso, tomorrowInfo.tomorrowW, specialFastTomorrow),
    [calendarEvents, tomorrowInfo.tomorrowIso, tomorrowInfo.tomorrowW, specialFastTomorrow]
  );

  const lowEnergyActive = p.lifeProfile.lowEnergyDateKey === todayCairoIso;
  const activeOneTimeSilenceMinutes =
    p.lifeProfile.oneTimeSilenceDateKey === todayCairoIso ? p.lifeProfile.oneTimeSilenceMinutes ?? 0 : 0;

  const {
    sanctuaryOverrideUntilMs, setSanctuaryOverrideUntilMs, sanctuaryOverrideUntilMsRef,
    activeSanctuary, handleCancelActiveSanctuaryEarly,
  } = useActiveSanctuary({
    nowTickMin: p.nowTickMin,
    prayers,
    bedtimeMin: dailyRhythmPlan.bedtimeMin,
    wakeMin: dailyRhythmPlan.wakeMin,
    lifeProfile: p.lifeProfile,
    oneTimeSilenceMinutes: activeOneTimeSilenceMinutes,
    quietMode: p.quietMode,
    weekday: tomorrowInfo.todayW,
    lastScheduledAlarmsJsonRef: p.lastScheduledAlarmsJsonRef,
    lastSyncedCloudAlarmsJsonRef: p.lastSyncedCloudAlarmsJsonRef,
    saveCloudUserSettingsRef: p.saveCloudUserSettingsRef,
    pushToTasksVaultRef: p.pushToTasksVaultRef,
  });

  useEffect(() => {
    if (activeSanctuary.type === 'prayer' && activeOneTimeSilenceMinutes >= 5) {
      p.wasInPrayerSanctuaryRef.current = true;
      return;
    }
    if (activeSanctuary.type !== 'prayer' && p.wasInPrayerSanctuaryRef.current) {
      p.wasInPrayerSanctuaryRef.current = false;
      p.updateLifeProfileLocal((prev) =>
        sanitizeLifeProfile({ ...prev, oneTimeSilenceMinutes: 0, oneTimeSilenceDateKey: '' })
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeSanctuary.type, activeOneTimeSilenceMinutes]);

  const effectiveDayMode: DayMode = dailyRhythmPlan.isFastingToday ? 'fasting' : p.dayMode;

  return {
    calendarList, setCalendarList, calendarEvents, setCalendarEvents, recentlyCreatedEventIdsRef,
    loadingEvents, setLoadingEvents, googleTaskLists, setGoogleTaskLists, googleTasks, setGoogleTasks,
    recentlyCreatedTaskIdsRef, loadingTasks, setLoadingTasks, weatherInfo, setWeatherInfo,
    gmailDigest, setGmailDigest, gmailScannedCount, setGmailScannedCount, loadingGmail, setLoadingGmail,
    gmailNeedsReauth, setGmailNeedsReauth, gmailError, setGmailError, chatMessages, setChatMessages,
    includePrayerAnchors, setIncludePrayerAnchors, useOfflineDemo, setUseOfflineDemo,
    completedOverrides, setCompletedOverrides, 
    profileLocation, activeLocation, activeTimeZone, todayCairoIso,
    dayTasks, timedDayTasks, prayers, todayCalendarMeta, tomorrowInfo, dailyRhythmPlan, tomorrowAlert, lowEnergyActive,
    activeOneTimeSilenceMinutes, sanctuaryOverrideUntilMs, setSanctuaryOverrideUntilMs,
    sanctuaryOverrideUntilMsRef, activeSanctuary, handleCancelActiveSanctuaryEarly, effectiveDayMode,
  };
}
