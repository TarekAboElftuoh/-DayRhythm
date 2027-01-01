import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type React from 'react';
import type {
  DayMode, GmailDigestItem, GoogleCalendarEventItem, GoogleCalendarInfo, LifeProfile,
  PersistedChatMessage, QuietModeType, TodayCalendarMeta, TomorrowAlertInfo, TravelState,
} from '../types/dayrhythm';
import { sleepContextFor, storedSunGate } from './sleepContext';
import type { UserSettingsPayload } from '../services/cloudState/types';
import { computeDailyRhythmPlan } from '../engines/lifeRhythmEngine';
import { prayersForDay } from '../engines/rhythm/dayContext';
import {
  DEFAULT_TZ, getDateIsoInTimeZone, getNowMinutesInTimeZone, getSpecialFastDay,
  getTimeZoneUtcOffsetHours, getTodayCalendarMeta, getWeekdayInTimeZone,
} from '../engines/prayerEngine';
import { usePlaceWeather } from './usePlaceWeather';
import { loadSavedChats } from '../utils/appHelpers/storage';
import { computeTomorrowAlert } from './computeTomorrowAlert';
import { loadSpecialFastDecisions, SPECIAL_FAST_DECISION_EVENT } from '../utils/specialFastDecisions';
import { loadCompleted, saveCompleted } from '../utils/completedStore';
import { sanitizeLifeProfile } from './sanitizers';
import { useActiveSanctuary } from './useActiveSanctuary';
import { useMinuteDerived } from './stores/clockStore';
import { useDayTasks } from '../components/dashboard/useDayTasks';
import { useDayTaskViews } from './useDayTaskViews';
import { weekdayOfIso } from '../engines/prayer/prayerWindows';
import { persistedSetter } from '../utils/persistedSetter';
import { trueNowMs } from '../engines/trueClock';
import { saveChats } from './saveChats';
import { bootCalendarEvents, bootCalendarList, bootGmailDigest, bootGmailScanned } from './workspaceBootCache';

export interface UseRhythmDerivedStateParams {
  lifeProfile: LifeProfile;
  travelState: TravelState;
  needsAuth: boolean;
  fastingOverride: 'auto' | 'fasting' | 'normal';
  quietMode: QuietModeType;
  dayMode: DayMode;
  wasInPrayerSanctuaryRef: React.MutableRefObject<boolean>;
  localWriteLockUntilRef: React.MutableRefObject<number>;
  lastScheduledAlarmsJsonRef: React.MutableRefObject<string>;
  lastSyncedCloudAlarmsJsonRef: React.MutableRefObject<string>;
  saveCloudUserSettingsRef: React.MutableRefObject<(patch?: Partial<UserSettingsPayload>) => Promise<void>>;
  updateLifeProfileLocal: (updater: (prev: LifeProfile) => LifeProfile) => LifeProfile;
}

export function useRhythmDerivedState(p: UseRhythmDerivedStateParams) {
  const [calendarList, setCalendarList] = useState<GoogleCalendarInfo[]>(bootCalendarList);
  const [calendarEvents, setCalendarEvents] = useState<GoogleCalendarEventItem[]>(bootCalendarEvents);
  const recentlyCreatedEventIdsRef = useRef<Set<string>>(new Set());
  const [loadingEvents, setLoadingEvents] = useState(false);

  const [gmailDigest, setGmailDigest] = useState<GmailDigestItem[]>(bootGmailDigest);
  const [gmailScannedCount, setGmailScannedCount] = useState<number>(bootGmailScanned);
  const [loadingGmail, setLoadingGmail] = useState(false);
  const [gmailNeedsReauth, setGmailNeedsReauth] = useState(false);
  const [gmailError, setGmailError] = useState('');
  const [chatMessages, rawSetChatMessages] = useState<PersistedChatMessage[]>(loadSavedChats);
  const [setChatMessages] = useState(() => persistedSetter(rawSetChatMessages, saveChats));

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
    const browserTz = typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : DEFAULT_TZ;
    return activeLocation.timeZone || p.lifeProfile.currentTimeZone || browserTz || DEFAULT_TZ;
  }, [activeLocation.timeZone, p.lifeProfile.currentTimeZone]);

  const todayCairoIso = useMinuteDerived(useCallback(() => getDateIsoInTimeZone(activeTimeZone, new Date(trueNowMs())), [activeTimeZone]));

  const weatherInfo = usePlaceWeather(activeLocation, todayCairoIso, p.needsAuth);

  // Single app-wide DayTasks instance: one Firestore listener + one rollover writer.
  const taskClockRef = useRef(() => ({ nowMin: 0, wakeMin: 0 }));
  const dayTasks = useDayTasks(todayCairoIso, taskClockRef);

  const prayers = useMemo(
    () => prayersForDay(activeLocation, todayCairoIso, activeTimeZone, p.lifeProfile.adhanLeadMinutes),
    [activeLocation, p.lifeProfile.adhanLeadMinutes, todayCairoIso, activeTimeZone]
  );

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const todayCalendarMeta: TodayCalendarMeta = useMemo(() => getTodayCalendarMeta(activeTimeZone, new Date(trueNowMs())), [activeTimeZone, todayCairoIso]);

  const tomorrowInfo = useMemo(() => {
    const tz = activeLocation.timeZone ?? p.lifeProfile.currentTimeZone ?? DEFAULT_TZ;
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
    if (!d || d.id === 'ramadan') return d;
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

  // Read on every render: a settings change re-renders the app after storage is written.
  const sunGate = storedSunGate(p.travelState);
  const sleepContext = useMemo(
    () => sleepContextFor({
      location: activeLocation, todayIso: todayCairoIso, timeZone: activeTimeZone,
      adhanLeadMinutes: p.lifeProfile.adhanLeadMinutes, calendarEvents, travelState: p.travelState,
    }),
    [activeLocation, todayCairoIso, activeTimeZone, p.lifeProfile.adhanLeadMinutes, calendarEvents, p.travelState]
  );

  const dailyRhythmPlan = useMemo(
    () =>
      computeDailyRhythmPlan(p.lifeProfile, prayers, {
        todayWeekday: tomorrowInfo.todayW,
        tomorrowWeekday: tomorrowInfo.tomorrowW,
        todayIso: todayCairoIso, tomorrowIso: tomorrowInfo.tomorrowIso, timeZone: activeTimeZone,
        fastingOverride: effectiveFastingOverride,
        fastingOverrideTomorrow: specialFastDecisions[tomorrowInfo.tomorrowIso] === 'normal' ? 'normal' : 'auto',
        heatBonusMl: weatherInfo?.heatBonusMl ?? 0,
        specialFastTodayAr: specialFastToday?.nameAr ?? null,
        specialFastTomorrowAr: specialFastTomorrow?.nameAr ?? null,
        specialFastYesterdayAr: resolveSpecialFast(
          new Date(Date.parse(`${todayCairoIso}T12:00:00Z`) - 86_400_000).toISOString().slice(0, 10))?.nameAr ?? null,
        dayBeforePrayers: sleepContext.dayBeforePrayers,
        yesterdayPrayers: sleepContext.yesterdayPrayers,
        tomorrowPrayers: sleepContext.tomorrowPrayers,
        extraBusy: sleepContext.extraBusy,
        yesterdayExtraBusy: sleepContext.yesterdayExtraBusy,
        dayBeforeExtraBusy: sleepContext.dayBeforeExtraBusy,
        tomorrowExtraBusy: sleepContext.tomorrowExtraBusy,
        sunGate,
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      tomorrowInfo.todayW, tomorrowInfo.tomorrowW, todayCairoIso, tomorrowInfo.tomorrowIso,
      activeTimeZone, effectiveFastingOverride, p.lifeProfile, prayers, weatherInfo?.heatBonusMl,
      specialFastToday, specialFastTomorrow, specialFastDecisions, sleepContext, sunGate?.morningMin, sunGate?.noon,
    ]
  );

  taskClockRef.current = () => ({ nowMin: getNowMinutesInTimeZone(activeTimeZone, new Date(trueNowMs())), wakeMin: dailyRhythmPlan.dayStartMin });

  const { timedDayTasks, ringableDayTasks, untimedDayTasksToday } = useDayTaskViews({
    tasks: dayTasks.tasks, rolloverMode: dayTasks.rolloverMode, todayIso: todayCairoIso,
    prayers, plan: dailyRhythmPlan, profile: p.lifeProfile,
  });

  const tomorrowAlert: TomorrowAlertInfo | null = useMemo(
    () => computeTomorrowAlert(calendarEvents, tomorrowInfo.tomorrowIso, tomorrowInfo.tomorrowW, specialFastTomorrow),
    [calendarEvents, tomorrowInfo.tomorrowIso, tomorrowInfo.tomorrowW, specialFastTomorrow]
  );
  const lowEnergyActive = p.lifeProfile.lowEnergyDateKey === todayCairoIso;
  const activeOneTimeSilenceMinutes = p.lifeProfile.oneTimeSilenceDateKey === todayCairoIso ? p.lifeProfile.oneTimeSilenceMinutes ?? 0 : 0;

  const {
    sanctuaryOverrideUntilMs, setSanctuaryOverrideUntilMs, sanctuaryOverrideUntilMsRef,
    activeSanctuary, handleCancelActiveSanctuaryEarly,
  } = useActiveSanctuary({
    prayers, plan: dailyRhythmPlan, bedtimeMin: dailyRhythmPlan.bedtimeMin, wakeMin: dailyRhythmPlan.wakeMin,
    todaySuhoorStartMin: dailyRhythmPlan.todaySuhoorStartMin, lifeProfile: p.lifeProfile,
    oneTimeSilenceMinutes: activeOneTimeSilenceMinutes, quietMode: p.quietMode, weekday: tomorrowInfo.todayW,
    lastScheduledAlarmsJsonRef: p.lastScheduledAlarmsJsonRef, lastSyncedCloudAlarmsJsonRef: p.lastSyncedCloudAlarmsJsonRef,
    saveCloudUserSettingsRef: p.saveCloudUserSettingsRef,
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
    loadingEvents, setLoadingEvents, weatherInfo,
    gmailDigest, setGmailDigest, gmailScannedCount, setGmailScannedCount, loadingGmail, setLoadingGmail,
    gmailNeedsReauth, setGmailNeedsReauth, gmailError, setGmailError, chatMessages, setChatMessages,
    includePrayerAnchors, setIncludePrayerAnchors, useOfflineDemo, setUseOfflineDemo,
    completedOverrides, setCompletedOverrides, 
    profileLocation, activeLocation, activeTimeZone, todayCairoIso,
    dayTasks, timedDayTasks, ringableDayTasks, untimedDayTasksToday, prayers, todayCalendarMeta, tomorrowInfo, dailyRhythmPlan, tomorrowAlert, lowEnergyActive,
    activeOneTimeSilenceMinutes, sanctuaryOverrideUntilMs, setSanctuaryOverrideUntilMs,
    sanctuaryOverrideUntilMsRef, activeSanctuary, handleCancelActiveSanctuaryEarly, effectiveDayMode, specialFastDecisions,
  };
}
