import type { TimedDayTask } from '../engines/rhythm/dayTaskTimeline';
import { useCallback, useMemo, useSyncExternalStore, type Dispatch, type SetStateAction } from 'react';
import { FRIDAY_WEEKDAY } from '../engines/prayer/prayerWindows';
import {
  CreativeActivityItem,
  CreativeActivityPlacement,
  DailyRhythmPlan,
  DayMode,
  DynamicHabit,
  FreeWindow,
  GoogleCalendarEventItem,
  LifeProfile,
  PrayerTimeItem,
  ResolvedHabitPlacement,
  ScheduleBlock,
  SunlightSettings,
  TravelState,
} from '../types/dayrhythm';
import {
  HOME_LOCATION,
  calculateEgyptianPrayerTimes,
  getWeekdayInTimeZone,
} from '../engines/prayerEngine';
import { trueNowMs } from '../engines/trueClock';
import {
  computeCreativePlacements,
  creativeFreeSlots,
  computeFreeWindows,
  resolveHabitsForDay,
} from '../engines/lifeRhythmEngine';
import { applyTravelMatrix, buildBaseSchedule } from '../engines/scheduleEngine';
import { pausedHabitIdsOn } from '../engines/schedule/travelPause';
import type { ComputedSunlightSession } from '../engines/sunlightEngine';
import { isDoneOn } from '../utils/completedStore';
import { useBaseLiveBlocks } from './useBaseLiveBlocks';
import { applyLocalMoves } from '../engines/rhythm/localMoves';
import { useMinuteDerived } from './stores/clockStore';
import { localBlockMovesSnapshot, subscribeLocalBlockMoves } from './localBlockMovesStore';

export interface UseAppScheduleDerivedParams {
  lifeProfile: LifeProfile;
  setOfflineBlocks: Dispatch<SetStateAction<ScheduleBlock[]>>;
  includePrayerAnchors: boolean;
  prayers: PrayerTimeItem[];
  todayCairoIso: string;
  needsAuth: boolean;
  calendarEvents: GoogleCalendarEventItem[];
  completedOverrides: Record<string, boolean>;
  useOfflineDemo: boolean;
  offlineBlocks: ScheduleBlock[];
  activeTimeZone: string;
  sunlightSettings: SunlightSettings;
  sunlightSessions: ComputedSunlightSession[];
  travelState: TravelState;
  dailyRhythmPlan: DailyRhythmPlan;
  lowEnergyActive: boolean;
  creativeActivities: CreativeActivityItem[];
  habits: DynamicHabit[];
  timedDayTasks: TimedDayTask[];
}

export function useAppScheduleDerived(p: UseAppScheduleDerivedParams) {
  const {
    lifeProfile,
    setOfflineBlocks,
    includePrayerAnchors,
    prayers,
    todayCairoIso,
    needsAuth,
    calendarEvents,
    completedOverrides,
    useOfflineDemo,
    offlineBlocks,
    activeTimeZone,
    sunlightSettings,
    sunlightSessions,
    travelState,
    dailyRhythmPlan,
    lowEnergyActive,
    creativeActivities,
    habits,
    timedDayTasks,
  } = p;

  const rebuildOfflineSchedule = useCallback(
    (nextMode: DayMode, nextTravel: TravelState, biweeklyPc: boolean) => {
      const loc = nextTravel.active ? nextTravel.location : HOME_LOCATION;
      const now = new Date(trueNowMs());
      const nextPrayers = calculateEgyptianPrayerTimes(loc, now, lifeProfile.adhanLeadMinutes);
      const weekday = getWeekdayInTimeZone(activeTimeZone, now);
      const base = buildBaseSchedule(nextMode, nextPrayers, {
        isFriday: weekday === FRIDAY_WEEKDAY,
        includeBiweeklyPcCleanup: biweeklyPc,
        weekday,
        prayerProfile: lifeProfile,
      });
      setOfflineBlocks(nextTravel.active ? applyTravelMatrix(base, nextTravel) : base);
    },
    [lifeProfile, activeTimeZone, setOfflineBlocks]
  );

  const baseLiveBlocks = useBaseLiveBlocks({
    includePrayerAnchors,
    prayers,
    todayCairoIso,
    needsAuth,
    calendarEvents,
    completedOverrides,
    useOfflineDemo,
    offlineBlocks,
    lifeProfile,
    activeTimeZone,
    sunlightSettings,
    sunlightSessions,
    travelState,
    lowEnergyActive,
  });

  const freeSlotsToday: FreeWindow[] = useMemo(
    () =>
      computeFreeWindows({
        prayers,
        plan: dailyRhythmPlan,
        profile: lifeProfile,
        occupiedBlocks: baseLiveBlocks,
      }),
    [prayers, dailyRhythmPlan, lifeProfile, baseLiveBlocks]
  );

  const resolvedHabits: ResolvedHabitPlacement[] = useMemo(
    () =>
      resolveHabitsForDay({
        habits,
        pausedHabitIds: pausedHabitIdsOn(travelState, todayCairoIso),
        prayers,
        plan: dailyRhythmPlan,
        profile: lifeProfile,
        occupiedBlocks: baseLiveBlocks,
        dayTasks: timedDayTasks,
        calendarEvents,
        todayIso: todayCairoIso,
        weekday: getWeekdayInTimeZone(activeTimeZone),
        timeZone: activeTimeZone,
        sunSessions: sunlightSessions,
      }),
    [habits, travelState, prayers, dailyRhythmPlan, baseLiveBlocks, timedDayTasks, calendarEvents, lifeProfile, todayCairoIso, activeTimeZone, sunlightSessions]
  );

  const creativeSlots = useMemo(
    () => creativeFreeSlots({
      prayers, plan: dailyRhythmPlan, profile: lifeProfile, occupiedBlocks: baseLiveBlocks, timed: timedDayTasks, habits: resolvedHabits,
    }),
    [prayers, dailyRhythmPlan, lifeProfile, baseLiveBlocks, timedDayTasks, resolvedHabits]
  );
  const creativePlacements: CreativeActivityPlacement[] = useMinuteDerived(useCallback(
    (nowMin: number) =>
      lowEnergyActive ? [] : computeCreativePlacements(creativeActivities, creativeSlots, todayCairoIso, nowMin),
    [lowEnergyActive, creativeActivities, creativeSlots, todayCairoIso]
  ));

  const localMoves = useSyncExternalStore(subscribeLocalBlockMoves, localBlockMovesSnapshot);
  const liveBlocks: ScheduleBlock[] = useMemo(() => {
    const creativeBlocks: ScheduleBlock[] = creativePlacements
      .filter((cp) => !cp.doneToday && cp.suggestedSlot)
      .filter(
        (cp) =>
          !baseLiveBlocks.some(
            (b) =>
              !b.deleted &&
              (b.googleEventId === cp.activity.calendarEventId || b.categoryAr.includes(cp.activity.name))
          )
      )
      .map((cp) => ({
        id: `creative_${cp.activity.id}`,
        emojiPair: cp.activity.emoji || '🎨',
        categoryAr: `${cp.activity.emoji || '🎨'} ${cp.activity.name} (${cp.sessionsInPeriod}/${cp.goalInPeriod} ${cp.periodLabelAr})`,
        categoryEn: `${cp.activity.emoji || '🎨'} ${cp.activity.name}`,
        startMin: cp.suggestedSlot!.startMin,
        durationMin: cp.activity.sessionMinutes,
        minDurationMin: 15,
        isAnchor: false,
        travelGroup: 'B_WORK' as const,
        canShiftEvening: true,
        completed: isDoneOn(completedOverrides, todayCairoIso, `creative_${cp.activity.id}`) ?? false,
        deleted: false,
        dateIso: todayCairoIso,
        source: 'creative' as const,
        creativeActivityId: cp.activity.id,
      }));

    return applyLocalMoves([...baseLiveBlocks, ...creativeBlocks], todayCairoIso, { ...localMoves, unplaced: {} }, dailyRhythmPlan.bedtimeMin)
      .sort((a, b) => a.startMin - b.startMin);
  }, [baseLiveBlocks, completedOverrides, creativePlacements, todayCairoIso, localMoves, dailyRhythmPlan.bedtimeMin]);

  return {
    rebuildOfflineSchedule,
    baseLiveBlocks,
    freeSlotsToday,
    creativePlacements,
    resolvedHabits,
    liveBlocks,
  };
}
