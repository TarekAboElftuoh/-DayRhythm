import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type {
  AppLanguage, HabitSunSessions,
  DailyRhythmPlan,
  DynamicHabit,
  GoogleCalendarEventItem,
  LifeProfile,
  MedicationItem,
  PrayerTimeItem,
  ScheduleBlock,
} from '../../types/dayrhythm';
import { getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { useMinuteClock } from './HeroCountdownClock';
import { buildDayTimelineModel, type DayTimelinePlacedItem, type TimedDayTask, type UntimedDayTask } from '../../engines/lifeRhythmEngine';
import { cleanCalendarText } from '../../services/apiClient';
import { eventOverlapSnapshot, subscribeEventOverlap } from '../../engines/rhythm/eventOverlapPrefs';
import { applyLocalMoves, type LocalEventDetails } from '../../engines/rhythm/localMoves';
import { advanceReopenedKeys, type ReopenedKeys } from './reopenedKeys';
import { buildRoutineEventTest, selectNonRoutineUpcomingEvents } from './upcomingEvents';

export function useTimelineModel({
  blocks, prayers, dailyRhythmPlan, lifeProfile, habits,
  medications = [],
  dayTasks, untimedDayTasks, calendarEvents,
  todayCairoIso,
  todayWeekday,
  activeTimeZone,
  language,
  calendarConnected, localEventDetails,
  autoPlacedBlockStarts,
  autoPlacedBlockDurations = {},
  unplacedLocalBlockIds,
  sunSessions,
}: {
  dayTasks?: TimedDayTask[];
  untimedDayTasks?: UntimedDayTask[];
  blocks: ScheduleBlock[];
  prayers: PrayerTimeItem[];
  dailyRhythmPlan: DailyRhythmPlan;
  lifeProfile: LifeProfile;
  habits: DynamicHabit[];
  medications?: MedicationItem[];
  calendarEvents: GoogleCalendarEventItem[];
  todayCairoIso: string;
  todayWeekday?: number;
  activeTimeZone: string;
  language: AppLanguage;
  calendarConnected: boolean;
  localEventDetails: Record<string, LocalEventDetails>;
  autoPlacedBlockStarts: Record<string, number>;
  autoPlacedBlockDurations?: Record<string, number>;
  unplacedLocalBlockIds: Record<string, boolean>;
  sunSessions?: HabitSunSessions;
}) {
  const activeBlocks = useMemo(() => blocks.filter((b) => !b.deleted), [blocks]);
  const deletedBlocks = useMemo(() => blocks.filter((b) => b.deleted), [blocks]);

  // Items the user restored from المنتهي back to today's schedule. Keyed by schedule block id
  // (or DayTask id). They stay active today even when their time has passed.
  const [reopenedKeys, setReopenedKeys] = useState<ReopenedKeys>({});
  useEffect(() => { setReopenedKeys({}); }, [todayCairoIso]);
  const timelineKeyOf = (p: DayTimelinePlacedItem): string => p.scheduleBlockId ?? p.dayTaskId ?? p.id;
  const restoreTimelineItem = useCallback((item: DayTimelinePlacedItem) => {
    const key = timelineKeyOf(item);
    setReopenedKeys((prev) => ({ ...prev, [key]: 'pending' }));
  }, []);

  const nowMinutes = useMinuteClock(activeTimeZone);

  // Pre-wake starts belong to the next biological day.
  const effectiveStartMin = (b: ScheduleBlock): number =>
    b.startMin < wakeMin ? b.startMin + 1440 : b.startMin;

  const isBlockFinishedOrPassed = (b: ScheduleBlock): boolean => {
    if (reopenedKeys[b.id]) return false;
    // Completed ("تم") items move to المنتهي immediately, regardless of their scheduled time.
    if (b.completed) return true;
    if (b.isAllDay) return false;
    if (b.dateIso && b.dateIso > todayCairoIso) return false;
    if (b.dateIso && b.dateIso < todayCairoIso) return true;
    const eStart = effectiveStartMin(b);
    return eStart + Math.max(1, b.durationMin) <= nowMinutes;
  };

  const effectiveBlocksForTimeline = useMemo(
    () => applyLocalMoves(blocks, todayCairoIso, { details: localEventDetails, starts: autoPlacedBlockStarts, durations: autoPlacedBlockDurations, unplaced: unplacedLocalBlockIds }, dailyRhythmPlan.bedtimeMin),
    [blocks, todayCairoIso, localEventDetails, autoPlacedBlockStarts, autoPlacedBlockDurations, unplacedLocalBlockIds, dailyRhythmPlan.bedtimeMin]
  );
  const effectiveActiveBlocks = useMemo(() => effectiveBlocksForTimeline.filter((b) => !b.deleted), [effectiveBlocksForTimeline]);

  // Biological day: starts at Wake-Up (not midnight). Pre-wake items belong to last night.
  const wakeMin = dailyRhythmPlan.dayStartMin;
  const dayWindowBlocks = useMemo(
    () => effectiveActiveBlocks.filter((b) => b.isAllDay || b.startMin >= wakeMin),
    [effectiveActiveBlocks, wakeMin]
  );

  const finishedTodayBlocks = useMemo(
    () => dayWindowBlocks.filter((b) => !reopenedKeys[b.id] && (b.completed || (nowMinutes >= wakeMin && isBlockFinishedOrPassed(b)))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayWindowBlocks, nowMinutes, wakeMin, todayCairoIso, reopenedKeys]
  );

  const remainingTodayBlocks = useMemo(
    () => {
      if (nowMinutes < wakeMin) return dayWindowBlocks;
      const finishedSet = new Set(finishedTodayBlocks);
      return dayWindowBlocks.filter((b) => !finishedSet.has(b));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [dayWindowBlocks, finishedTodayBlocks, nowMinutes, wakeMin]
  );

  const formatDurationLabel = (totalMin: number): string => {
    const safe = Math.max(0, Math.round(totalMin));
    if (safe === 0) return language === 'ar' ? 'بدون مدة' : '0m';
    const h = Math.floor(safe / 60);
    const m = safe % 60;
    if (language !== 'ar') return h === 0 ? `${m}m` : m === 0 ? `${h}h` : `${h}h ${m}m`;
    return h === 0 ? `${m} د` : m === 0 ? `${h} س` : `${h} س ${m} د`;
  };

  const getEventCairoDateIso = (isoStr: string): string => {
    if (!isoStr) return '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(isoStr)) return isoStr;
    const d = new Date(isoStr);
    return Number.isNaN(d.getTime()) ? isoStr.slice(0, 10) : getDateIsoInTimeZone(activeTimeZone, d);
  };

  const formatCairoDayHeading = (dateIso: string): string => {
    const d = new Date(`${dateIso}T12:00:00Z`);
    if (Number.isNaN(d.getTime())) return dateIso;
    return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-US', {
      timeZone: activeTimeZone, weekday: 'long', day: 'numeric', month: 'short', numberingSystem: 'latn',
    }).format(d);
  };

  const resolveCalendarEventText = (ev: GoogleCalendarEventItem): { title: string; detail: string } => {
    const rawSummary = (ev.summary || '').trim();
    const cleanedDesc = cleanCalendarText(ev.description);
    const descLines = cleanedDesc.split('\n').map((line) => line.trim()).filter(Boolean);
    const strippedSummary = rawSummary.replace(/\p{Extended_Pictographic}/gu, '').replace(/[\uFE0F\u200D\u20E3·\-–—|•]+/g, ' ').trim();
    if (strippedSummary.length > 0) {
      return { title: rawSummary, detail: descLines.length > 0 && descLines[0] !== rawSummary ? descLines.join(' · ') : '' };
    }
    if (descLines.length > 0) {
      return { title: `${rawSummary ? `${rawSummary} ` : ''}${descLines[0]}`.trim(), detail: descLines.slice(1).join(' · ') };
    }
    return { title: rawSummary || 'موعد', detail: '' };
  };

  const tomorrowCairoIso = useMemo(() => {
    const base = new Date(`${todayCairoIso}T12:00:00Z`);
    base.setUTCDate(base.getUTCDate() + 1);
    return base.toISOString().slice(0, 10);
  }, [todayCairoIso]);

  const isRoutineEvent = useMemo(
    () => buildRoutineEventTest(calendarEvents, getEventCairoDateIso, (ev) => resolveCalendarEventText(ev).title),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [calendarEvents, activeTimeZone, language]
  );

  const tomorrowEvents = useMemo(
    () => calendarEvents.filter((ev) => {
      if (isRoutineEvent(ev)) return false;
      const startIso = getEventCairoDateIso(ev.start);
      if (ev.isAllDay && ev.end) {
        const endIso = getEventCairoDateIso(ev.end);
        if (endIso > startIso) return tomorrowCairoIso >= startIso && tomorrowCairoIso < endIso;
      }
      return startIso === tomorrowCairoIso;
    }).sort((a, b) => a.start.localeCompare(b.start)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [calendarEvents, tomorrowCairoIso, isRoutineEvent]
  );

  const nonRoutineUpcomingEvents = useMemo(
    () => calendarConnected ? selectNonRoutineUpcomingEvents(calendarEvents, todayCairoIso, Date.now(), getEventCairoDateIso, isRoutineEvent) : [],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [calendarConnected, calendarEvents, todayCairoIso, isRoutineEvent, nowMinutes]
  );

  const [selected, setTimelineFilter] = useState<'today' | 'tomorrow' | 'special' | 'done'>('today');
  const timelineFilter = selected === 'special' && !nonRoutineUpcomingEvents.length ? 'today' : selected;
  if (selected !== timelineFilter) setTimelineFilter(timelineFilter);
  const filteredBlocks = timelineFilter === 'done' ? finishedTodayBlocks : remainingTodayBlocks;

  const eventOverlap = useSyncExternalStore(subscribeEventOverlap, eventOverlapSnapshot);
  const rawDayTimelineModel = useMemo(
    () =>
      buildDayTimelineModel({
        prayers, plan: dailyRhythmPlan, profile: lifeProfile, habits, medications,
        blocks: effectiveBlocksForTimeline, dayTasks, untimedDayTasks, calendarEvents,
        todayIso: todayCairoIso, weekday: todayWeekday, timeZone: activeTimeZone, nowMin: nowMinutes, sunSessions,
      }),
    [eventOverlap, sunSessions, prayers, dailyRhythmPlan, lifeProfile, habits, medications, effectiveBlocksForTimeline, dayTasks, untimedDayTasks, calendarEvents, todayCairoIso, todayWeekday, activeTimeZone, nowMinutes]
  );

  useEffect(() => {
    setReopenedKeys((prev) => advanceReopenedKeys(prev, [
      ...dayWindowBlocks.map((b) => ({ key: b.id, finished: b.completed })),
      ...rawDayTimelineModel.placedBlocks.map((p) => ({ key: timelineKeyOf(p), finished: p.completed })),
    ]));
  }, [dayWindowBlocks, rawDayTimelineModel]);

  const dayTimelineModel = useMemo(() => {
    const model = rawDayTimelineModel;
    if (timelineFilter !== 'today' && timelineFilter !== 'done') return model;
    // Locked blocks (prayers, sleep, background anchors) are pinned: never swept into المنتهي
    // and never removed from the grid once their time passes.
    const isPBDone = (p: DayTimelinePlacedItem) => {
      if (reopenedKeys[timelineKeyOf(p)]) return false;
      if (p.completed) return true;
      if (nowMinutes < wakeMin) return false;
      const eff = p.startMin < wakeMin ? p.startMin + 1440 : p.startMin;
      return eff + Math.max(1, p.durationMin) <= nowMinutes;
    };
    if (timelineFilter === 'done') {
      return {
        ...model,
        lockedBlocks: [],
        // Everything in المنتهي is shown as done, even when only its time has passed.
        placedBlocks: model.placedBlocks.filter(isPBDone).map((p) => ({ ...p, completed: true })),
        unplacedBlocks: [],
      };
    }
    return {
      ...model,
      placedBlocks: model.placedBlocks
        .filter((p) => !isPBDone(p))
        .map((p) => (reopenedKeys[timelineKeyOf(p)] && p.completed ? { ...p, completed: false } : p)),
    };
  }, [rawDayTimelineModel, timelineFilter, nowMinutes, wakeMin, reopenedKeys]);

  return {
    activeBlocks, deletedBlocks, nowMinutes, remainingTodayBlocks,
    finishedTodayBlocks, filteredBlocks, tomorrowCairoIso, tomorrowEvents,
    timelineFilter, setTimelineFilter, nonRoutineUpcomingEvents, dayTimelineModel, formatDurationLabel,
    // Unfiltered: task bar and event modal busy/locked time must not follow the schedule filter.
    todayPlaced: rawDayTimelineModel.placedBlocks, todayLocked: rawDayTimelineModel.lockedBlocks,
    getEventCairoDateIso, formatCairoDayHeading, resolveCalendarEventText, restoreTimelineItem,
  };
}
