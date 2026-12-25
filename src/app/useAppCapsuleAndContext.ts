import { useMemo, type MutableRefObject } from 'react';
import { fenceUntrusted } from '../ai/untrustedText';
import type { User } from 'firebase/auth';
import {
  ActiveSanctuaryState,
  CreativeActivityItem,
  CreativeActivityPlacement,
  DailyRhythmPlan,
  DualStreaks,
  FreeWindow,
  GoogleCalendarEventItem,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  MemoryItem,
  PrayerTimeItem,
  ResolvedHabitPlacement,
  ScheduleBlock,
  TodayCalendarMeta,
  TomorrowAlertInfo,
  TravelState,
  WeatherHydrationInfo,
} from '../types/dayrhythm';
import { formatMinutes12h } from '../engines/prayerEngine';
import { buildMedDayContext } from '../engines/rhythm/medDayContext';
import { selectNextDoses } from '../engines/rhythm/medCardSelectors';
import { buildLifeProfileGeminiSummary } from '../engines/lifeRhythmEngine';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import { buildCapsuleTimerState } from './buildCapsuleTimerState';
import { useDismissedKeysVersion } from './useDismissedKeysVersion';
import type { TimedDayTask, UntimedDayTask } from '../engines/rhythm/dayTaskTimeline';
import { habitPlacementsToBlocks } from './habitUpcoming';

export interface UseAppCapsuleAndContextParams {
  activeTimeZone: string;
  prayers: PrayerTimeItem[];
  medications: MedicationItem[];
  todayCairoIso: string;
  dailyRhythmPlan: DailyRhythmPlan;
  nowTickMin: number;
  needsAuth: boolean;
  useOfflineDemo: boolean;
  firebaseUser: User | null;
  streaks: DualStreaks;
  calendarEvents: GoogleCalendarEventItem[];
  dayTasks?: TimedDayTask[];
  /** Today's untimed tasks; the capsule fallback reads them from WS-B on. */
  untimedDayTasks?: UntimedDayTask[];
  creativeActivities: CreativeActivityItem[];
  memories: MemoryItem[];
  liveBlocks: ScheduleBlock[];
  acknowledgedBlockIdsRef: MutableRefObject<Set<string>>;
  sunlightSessions: ComputedSunlightSession[];
  lifeProfile: LifeProfile;
  hydrationHistory: HydrationDayLog[];
  hydrationToday: HydrationDayLog;
  travelState: TravelState;
  weatherInfo: WeatherHydrationInfo | null;
  todayCalendarMeta: TodayCalendarMeta;
  creativePlacements: CreativeActivityPlacement[];
  freeSlotsToday: FreeWindow[];
  tomorrowAlert: TomorrowAlertInfo | null;
  activeSanctuary: ActiveSanctuaryState;
  activeLocation: { nameAr: string };
  resolvedHabits?: ResolvedHabitPlacement[];
}

export function useAppCapsuleAndContext(p: UseAppCapsuleAndContextParams) {
  const {
    activeTimeZone,
    prayers,
    medications,
    todayCairoIso,
    dailyRhythmPlan,
    nowTickMin,
    needsAuth,
    useOfflineDemo,
    firebaseUser,
    streaks,
    calendarEvents,
    dayTasks,
    untimedDayTasks,
    creativeActivities,
    memories,
    liveBlocks,
    acknowledgedBlockIdsRef,
    sunlightSessions,
    lifeProfile,
    hydrationHistory,
    hydrationToday,
    travelState,
    weatherInfo,
    todayCalendarMeta,
    creativePlacements,
    freeSlotsToday,
    tomorrowAlert,
    activeSanctuary,
    activeLocation,
    resolvedHabits,
  } = p;

  const habitBlocks = useMemo(
    () => habitPlacementsToBlocks(resolvedHabits, todayCairoIso),
    [resolvedHabits, todayCairoIso]
  );

  const nextMedicationQuick = useMemo(() => {
    const medDay = buildMedDayContext({ dateIso: todayCairoIso, prayers, plan: dailyRhythmPlan, profile: lifeProfile });
    const next = selectNextDoses(medications, medDay, nowTickMin, travelState)[0];
    return next ? { id: next.id, name: next.name, doseTime24: next.doseTime24, timeLabel: next.timeLabel } : null;
  }, [dailyRhythmPlan, lifeProfile, medications, nowTickMin, prayers, todayCairoIso, travelState]);

  const hasDailyWirdHabit = useMemo(() => {
    if (needsAuth || !firebaseUser?.uid || firebaseUser.isAnonymous) return false;
    if (streaks.dailyCommitmentDays > 0 || streaks.dailyCommitmentDoneToday) return true;
    const wirdRe = /(ورد|الورد|قرآن|قران|أذكار|اذكار|تلاوة|الالتزام اليومي|🌱)/i;
    if (calendarEvents.some((e) => wirdRe.test(`${e.summary ?? ''} ${e.description ?? ''}`))) return true;
    if ((dayTasks ?? []).some((t) => wirdRe.test(t.title)) || (untimedDayTasks ?? []).some((t) => wirdRe.test(t.title))) return true;
    if (creativeActivities.some((a) => wirdRe.test(`${a.name} ${a.emoji}`))) return true;
    if (memories.some((m) => wirdRe.test(m.ruleText))) return true;
    return false;
  }, [needsAuth, firebaseUser?.uid, firebaseUser?.isAnonymous, streaks.dailyCommitmentDays, streaks.dailyCommitmentDoneToday, calendarEvents, dayTasks, untimedDayTasks, creativeActivities, memories]);

  const nextActiveBlock = useMemo(() => {
    if (needsAuth && !useOfflineDemo) return null;
    const isUpcoming = (b: ScheduleBlock) =>
      !b.completed && !b.deleted && (b.isAllDay || b.startMin + Math.max(1, b.durationMin) > nowTickMin);
    const nextLive = liveBlocks.find(isUpcoming) ?? null;
    if (nextLive?.isAllDay) return nextLive;
    const nextHabit = habitBlocks
      .filter((b) => isUpcoming(b) && !acknowledgedBlockIdsRef.current.has(b.id))
      .sort((a, b) => a.startMin - b.startMin)[0];
    if (nextHabit && (!nextLive || nextHabit.startMin < nextLive.startMin)) return nextHabit;
    return nextLive;
  }, [needsAuth, useOfflineDemo, liveBlocks, habitBlocks, acknowledgedBlockIdsRef, nowTickMin]);

  const dismissedVersion = useDismissedKeysVersion();
  const capsuleTimerState = useMemo(
    () =>
      buildCapsuleTimerState({
        needsAuth, useOfflineDemo, activeTimeZone, capsuleNowMs: Date.now(), todayCairoIso, travelState,
        liveBlocks, acknowledgedBlockIds: acknowledgedBlockIdsRef.current, sunlightSessions,
        lifeProfile, hydrationHistory, dailyRhythmPlan, prayers, medications, dayTasks, untimedDayTasks, nextActiveBlock, habitBlocks,
      }),
    [habitBlocks, needsAuth, useOfflineDemo, activeTimeZone, liveBlocks, hydrationHistory, dailyRhythmPlan, medications, prayers, dayTasks, untimedDayTasks, todayCairoIso, nextActiveBlock, nowTickMin, travelState, sunlightSessions, lifeProfile, acknowledgedBlockIdsRef, dismissedVersion]
  );

  const assistantContextSummary = useMemo(() => {
    const lifeConstitution = buildLifeProfileGeminiSummary(
      lifeProfile, dailyRhythmPlan, memories, weatherInfo, todayCalendarMeta,
      creativePlacements, freeSlotsToday, tomorrowAlert, todayCairoIso
    );
    const prayerLines = prayers
      .filter((pr) => pr.isObligatory)
      .map((pr) => `${pr.nameAr}: ${formatMinutes12h(pr.adhanMinutes, 'ar')} (تنبيه ${formatMinutes12h(pr.alarmMinutes, 'ar')})`)
      .join(' | ');
    return `
${lifeConstitution}
حالة حماية الصوت الآن: ${activeSanctuary.type === 'none' ? 'عادي' : activeSanctuary.labelAr}
مواقيت الصلاة اليوم (${activeLocation.nameAr}): ${prayerLines}
الترطيب المسجل اليوم: ${hydrationToday.cupsLogged}/${hydrationToday.targetCups} كوب (${hydrationToday.cupsLogged * lifeProfile.cupSizeMl} / ${dailyRhythmPlan.activeTargetMl} مل)
الحدث القادم: ${nextActiveBlock ? `${nextActiveBlock.emojiPair} ${fenceUntrusted('event_title', nextActiveBlock.categoryAr, 80)} (${formatMinutes12h(nextActiveBlock.startMin, 'ar')})` : 'لا يوجد'}
`.trim();
  }, [
    activeLocation.nameAr, activeSanctuary, creativePlacements, dailyRhythmPlan, freeSlotsToday,
    hydrationToday.cupsLogged, hydrationToday.targetCups, lifeProfile, memories, nextActiveBlock,
    prayers, todayCairoIso, todayCalendarMeta, tomorrowAlert, weatherInfo,
  ]);

  return {
    nextMedicationQuick,
    hasDailyWirdHabit,
    nextActiveBlock,
    habitBlocks,
    capsuleTimerState,
    assistantContextSummary,
  };
}
