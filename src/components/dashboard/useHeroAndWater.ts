import { useMemo } from 'react';
import type {
  DailyRhythmPlan,
  GoogleTaskItem,
  HydrationDayLog,
  PrayerTimeItem,
  ScheduleBlock,
} from '../../types/dayrhythm';
import { resolveBlockDisplayInfo } from '../../services/apiClient';
import { pickNextBlock } from '../../engines/rhythm/pickNextBlock';
import { collectUpNextItems, type UpNextInput } from '../../engines/rhythm/upNextCandidates';
import { rankUpNext } from '../../engines/rhythm/upNextRank';

export function useHeroAndWater({
  remainingTodayBlocks,
  finishedTodayBlocks,
  prayers,
  prayersReady,
  calendarConnected,
  nowMinutes,
  dailyRhythmPlan,
  hydrationToday,
  googleTasks,
  selectedTaskListId,
  habitBlocks,
  upNext,
}: {
  habitBlocks?: ScheduleBlock[];
  upNext: Pick<UpNextInput, 'todayCairoIso' | 'activeTimeZone' | 'lifeProfile' | 'travelState' | 'medications' | 'dayTasks' | 'sunlightSessions'>;
  remainingTodayBlocks: ScheduleBlock[];
  finishedTodayBlocks: ScheduleBlock[];
  prayers: PrayerTimeItem[];
  prayersReady?: boolean;
  calendarConnected: boolean;
  nowMinutes: number;
  dailyRhythmPlan: DailyRhythmPlan;
  hydrationToday: HydrationDayLog;
  googleTasks: GoogleTaskItem[];
  selectedTaskListId: string;
}) {
  const { todayCairoIso, activeTimeZone, lifeProfile, travelState, medications, dayTasks, sunlightSessions } = upNext;
  const ranked = useMemo(
    () =>
      calendarConnected
        ? rankUpNext(
            collectUpNextItems({
              todayCairoIso, activeTimeZone, lifeProfile, travelState, medications, dayTasks, sunlightSessions,
              nowMin: nowMinutes, blocks: remainingTodayBlocks,
              knownBlocks: [...remainingTodayBlocks, ...finishedTodayBlocks],
              habitBlocks, prayers, dailyRhythmPlan, googleTasks, cupsDone: hydrationToday.slots,
            }),
            nowMinutes
          )
        : null,
    [calendarConnected, todayCairoIso, activeTimeZone, lifeProfile, travelState, medications, dayTasks, sunlightSessions,
      nowMinutes, remainingTodayBlocks, finishedTodayBlocks, habitBlocks, prayers, dailyRhythmPlan, googleTasks, hydrationToday.slots]
  );

  const nextAlarmBlock = useMemo(
    () =>
      ranked
        ? ranked.main?.block ?? remainingTodayBlocks.find((b) => b.isAllDay) ?? null
        : pickNextBlock(remainingTodayBlocks, habitBlocks ?? [], nowMinutes),
    [ranked, remainingTodayBlocks, habitBlocks, nowMinutes]
  );

  const upNextSecond = useMemo(() => {
    const block = ranked?.second?.block;
    return block
      ? { emoji: block.emojiPair, title: resolveBlockDisplayInfo(block).title, inMin: block.startMin - nowMinutes }
      : null;
  }, [ranked, nowMinutes]);

  const nextObligatoryPrayerId = useMemo(() => {
    const obligatory = prayers.filter((p) => p.isObligatory);
    const upcoming = obligatory.find((p) => p.adhanMinutes >= nowMinutes);
    return upcoming?.id ?? obligatory[0]?.id ?? null;
  }, [prayers, nowMinutes]);

  const isNextBlockHappeningNow = Boolean(
    nextAlarmBlock &&
      !nextAlarmBlock.isAllDay &&
      nextAlarmBlock.startMin <= nowMinutes &&
      nextAlarmBlock.startMin + Math.max(1, nextAlarmBlock.durationMin) > nowMinutes
  );

  const nextAlarmDisplay = useMemo(() => resolveBlockDisplayInfo(nextAlarmBlock), [nextAlarmBlock]);

  const guestNextPrayer = useMemo(() => {
    if (calendarConnected || !(prayersReady ?? false)) return null;
    const prayer = prayers.find((p) => p.id === nextObligatoryPrayerId);
    if (!prayer) return null;
    const isTomorrow = prayer.adhanMinutes < nowMinutes;
    return { prayer, targetSec: (prayer.adhanMinutes + (isTomorrow ? 1440 : 0)) * 60 };
  }, [calendarConnected, prayersReady, prayers, nextObligatoryPrayerId, nowMinutes]);

  const heroProgressPct = useMemo(() => {
    const nowSecOfDay = nowMinutes * 60;
    if (!calendarConnected) {
      if (!guestNextPrayer) return 0;
      const obligatory = prayers.filter((p) => p.isObligatory);
      const nextIdx = obligatory.findIndex((p) => p.id === guestNextPrayer.prayer.id);
      const prevPrayer = nextIdx > 0 ? obligatory[nextIdx - 1] : obligatory[obligatory.length - 1];
      const startSec = prevPrayer ? (prevPrayer.adhanMinutes > guestNextPrayer.prayer.adhanMinutes ? prevPrayer.adhanMinutes - 1440 : prevPrayer.adhanMinutes) * 60 : 0;
      const adjustedNow = nowSecOfDay < startSec ? nowSecOfDay + 1440 : nowSecOfDay;
      return Math.min(100, Math.max(4, Math.round(((adjustedNow - startSec) / Math.max(60, guestNextPrayer.targetSec - startSec)) * 100)));
    }
    if (!nextAlarmBlock) return 100;
    if (isNextBlockHappeningNow) {
      return Math.min(100, Math.max(2, Math.round(((nowSecOfDay - nextAlarmBlock.startMin * 60) / Math.max(60, nextAlarmBlock.durationMin * 60)) * 100)));
    }
    const lastFinished = finishedTodayBlocks[finishedTodayBlocks.length - 1];
    const windowStartSec = lastFinished ? (lastFinished.startMin + Math.max(0, lastFinished.durationMin)) * 60 : 0;
    return Math.min(100, Math.max(4, Math.round(((nowSecOfDay - windowStartSec) / Math.max(60, nextAlarmBlock.startMin * 60 - windowStartSec)) * 100)));
  }, [calendarConnected, guestNextPrayer, prayers, nextAlarmBlock, isNextBlockHappeningNow, finishedTodayBlocks, nowMinutes]);

  const scheduledHydrationSlots = dailyRhythmPlan.hydrationSlots;
  const scheduledTargetCups = scheduledHydrationSlots.length;
  const displayedCupsLogged = hydrationToday.slots.filter(Boolean).length; // may exceed a lowered target
  const totalMl = displayedCupsLogged * dailyRhythmPlan.cupSizeMl;
  const targetMl = scheduledTargetCups * dailyRhythmPlan.cupSizeMl;
  const waterPct = Math.min(100, Math.round((displayedCupsLogged / Math.max(1, scheduledTargetCups)) * 100));

  const nextWaterSlot = useMemo(() => {
    const upcoming = dailyRhythmPlan.hydrationSlots.find((slot, idx) => !hydrationToday.slots[idx] && slot.timeMinutes >= nowMinutes);
    return upcoming ?? dailyRhythmPlan.hydrationSlots.find((_, idx) => !hydrationToday.slots[idx]) ?? null;
  }, [dailyRhythmPlan.hydrationSlots, hydrationToday.slots, nowMinutes]);

  const visibleTasks = useMemo(() => {
    const base = selectedTaskListId === 'all' ? googleTasks : googleTasks.filter((tk) => tk.taskListId === selectedTaskListId);
    return base
      .filter((tk) => tk.title !== 'sync_state' && tk.taskListTitle !== '[DayRhythm Sync Vault]')
      .sort((a, b) => (a.status !== b.status ? (a.status === 'needsAction' ? -1 : 1) : (a.due ?? '9999').localeCompare(b.due ?? '9999')));
  }, [googleTasks, selectedTaskListId]);

  const openTasksCount = useMemo(
    () => googleTasks.filter((tk) => tk.status !== 'completed' && tk.title !== 'sync_state' && tk.taskListTitle !== '[DayRhythm Sync Vault]').length,
    [googleTasks]
  );

  return {
    nextAlarmBlock, upNextSecond, nextObligatoryPrayerId, isNextBlockHappeningNow, nextAlarmDisplay,
    guestNextPrayer, heroProgressPct, scheduledHydrationSlots,
    scheduledTargetCups, displayedCupsLogged, totalMl, targetMl, waterPct, nextWaterSlot,
    visibleTasks, openTasksCount,
  };
}
