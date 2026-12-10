import { busySpans } from '../tasks/taskScrub';
import { isBackgroundTimelineItem } from '../timeline/types';
import { useCallback, useMemo, useRef, useState } from 'react';
import type React from 'react';
import type {
  CreativeActivityPlacement,
  GmailDigestItem,
  GoogleCalendarEventItem,
  MedicationActionProposal,
  TaskActionProposal,
  TaskSoundCategory,
} from '../../types/dayrhythm';
import { getDateIsoInTimeZone } from '../../engines/prayerEngine';
import { buildLockedIntervalsAndBlocks, ringableDayTasks, selectTimedDayTasksOn, selectUntimedDayTasksOn } from '../../engines/lifeRhythmEngine';
import { weekdayOfIso } from '../../engines/prayer/prayerWindows';
import { isMedActiveOn } from '../../engines/rhythm/medDayContext';
import { filterTravelPausedHabits } from '../../engines/schedule/travelPause';
import type { DashboardViewProps } from './types';
import { useMedicationsSummary } from './useMedicationsSummary';
import { useTimelineModel } from './useTimelineModel';
import { useTimelineMoves } from './useTimelineMoves';
import { useHeroAndWater } from './useHeroAndWater';
import { countOpenTasks } from './useDayTasks';
import { habitPlacementsToBlocks } from '../../app/habitUpcoming';
import { useHabitFormState } from './useHabitFormState';
import { useNewEventFormState } from './useNewEventFormState';
import { useMedicationFormState } from './useMedicationFormState';

export function useDashboardController(props: DashboardViewProps) {
  const activeTimeZone = props.activeTimeZone ?? 'Africa/Cairo';
  const todayCairoIso = getDateIsoInTimeZone(activeTimeZone);

  const [showTrash, setShowTrash] = useState(false);
  const [autoPlacedBlockStarts, setAutoPlacedBlockStarts] = useState<Record<string, number>>({});
  const [autoPlacedBlockDurations, setAutoPlacedBlockDurations] = useState<Record<string, number>>({});
  const [unplacedLocalBlockIds, setUnplacedLocalBlockIds] = useState<Record<string, boolean>>({});
  const [isSyncingAutoPlace, setIsSyncingAutoPlace] = useState(false);
  const [showSilentInbox, setShowSilentInbox] = useState(false);
  const [confirmCancelSanctuary, setConfirmCancelSanctuary] = useState(false);
  const [showGmailDrawer, setShowGmailDrawer] = useState(false);
  const [showTaskScheduleRow, setShowTaskScheduleRow] = useState(false);
  const [creatingTaskNow, setCreatingTaskNow] = useState(false);
  const [showAllCreative, setShowAllCreative] = useState(false);
  const [showPlannedHabits, setShowPlannedHabits] = useState(false);
  const [showHydrationSchedule, setShowHydrationSchedule] = useState(false);
  const [showWaterChart, setShowWaterChart] = useState(false);
  const [showMedChart, setShowMedChart] = useState(false);
  const [showSleepCheckinEdit, setShowSleepCheckinEdit] = useState(false);
  const [scheduleCardMode, setScheduleCardMode] = useState<'schedule' | 'tasks'>('schedule');
  const [confirmHeroCompleteId, setConfirmHeroCompleteId] = useState<string | null>(null);
  const [timelineFilter, setTimelineFilter] = useState<'today' | 'tomorrow' | 'special' | 'done'>('today');
  const [selectedTaskListId, setSelectedTaskListId] = useState<string>('all');
  const [syncLoading, setSyncLoading] = useState(false);
  const [confirmDeleteGoogleEv, setConfirmDeleteGoogleEv] = useState<GoogleCalendarEventItem | null>(null);
  const [pendingTaskConfirmation, setPendingTaskConfirmation] = useState<TaskActionProposal | null>(null);
  const [pendingGmailEventConfirm, setPendingGmailEventConfirm] = useState<GmailDigestItem | null>(null);
  const [pendingCreativeCalendarConfirm, setPendingCreativeCalendarConfirm] = useState<CreativeActivityPlacement | null>(null);
  const [addedGmailIds, setAddedGmailIds] = useState<Record<string, boolean>>({});
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDueIso, setNewTaskDueIso] = useState('');
  const [newTaskTime24, setNewTaskTime24] = useState('');

  const medSummary = useMedicationsSummary({
    medications: props.medications, prayers: props.prayers, dailyRhythmPlan: props.dailyRhythmPlan,
    todayCairoIso, activeTimeZone, lifeProfile: props.lifeProfile, travelState: props.travelState,
  });

  const dayTasks = props.dayTasks;
  const { tasks: allDayTasks, rolloverMode } = dayTasks;
  const timedDayTasks = useMemo(() => selectTimedDayTasksOn(allDayTasks, todayCairoIso, rolloverMode), [allDayTasks, todayCairoIso, rolloverMode]);
  const untimedDayTasks = useMemo(() => selectUntimedDayTasksOn(allDayTasks, todayCairoIso, rolloverMode), [allDayTasks, todayCairoIso, rolloverMode]);
  const collisionIntervals = useMemo(
    () => buildLockedIntervalsAndBlocks(props.prayers, props.dailyRhythmPlan, props.lifeProfile, weekdayOfIso(todayCairoIso)).collisionIntervals,
    [props.prayers, props.dailyRhythmPlan, props.lifeProfile, todayCairoIso]
  );
  // Same anchor source as الجدول: prayers + sleep only (advisory whisper in the task time scrub).
  const taskAnchors = useMemo(() => collisionIntervals.filter((i) => i.kind === 'prayer' || i.kind === 'sleep'), [collisionIntervals]);
  // القادم skips tasks blocked by any prayer, sleep, Suhoor or nap window: those sit in the tray.
  const ringable = useMemo(() => ringableDayTasks(timedDayTasks, collisionIntervals), [timedDayTasks, collisionIntervals]);

  const scheduledHabits = useMemo(
    () => filterTravelPausedHabits(props.habits ?? [], props.travelState, todayCairoIso),
    [props.habits, props.travelState, todayCairoIso]
  );

  const scheduledMeds = useMemo(
    () => (props.medications ?? []).filter((m) => isMedActiveOn(m, todayCairoIso, props.travelState)),
    [props.medications, props.travelState, todayCairoIso]
  );

  const timelineModelData = useTimelineModel({
    dayTasks: timedDayTasks, untimedDayTasks,
    blocks: props.blocks, prayers: props.prayers, dailyRhythmPlan: props.dailyRhythmPlan,
    lifeProfile: props.lifeProfile, habits: scheduledHabits, medications: scheduledMeds,
    calendarEvents: props.calendarEvents, todayCairoIso,
    todayWeekday: medSummary.last7CairoDays[medSummary.last7CairoDays.length - 1]?.weekdayNum,
    activeTimeZone, language: props.language, timelineFilter, autoPlacedBlockStarts, autoPlacedBlockDurations, unplacedLocalBlockIds,
    sunSessions: props.sunlightSessions,
  });

  const taskBusy = useMemo(
    () => busySpans(timelineModelData.todayPlaced.filter((p) => !isBackgroundTimelineItem(p))),
    [timelineModelData.todayPlaced]
  );

  const moveDeps = {
    calendarConnected: props.calendarConnected, setIsSyncingAutoPlace,
    setAutoPlacedBlockStarts, setAutoPlacedBlockDurations, setUnplacedLocalBlockIds, onUpdateHabit: props.onUpdateHabit,
    onExecuteCalendarActions: props.onExecuteCalendarActions, onPatchDayTask: dayTasks.patch,
    getDayTaskDurationMin: (id: string) => allDayTasks.find((t) => t.id === id)?.durationMin,
  };
  const timelineMoves = useTimelineMoves({ ...moveDeps, targetDate: todayCairoIso });
  const tomorrowMoves = useTimelineMoves({ ...moveDeps, targetDate: timelineModelData.tomorrowCairoIso });

  const habitBlocks = useMemo(
    () => habitPlacementsToBlocks(props.resolvedHabits, todayCairoIso),
    [props.resolvedHabits, todayCairoIso]
  );

  const heroAndWater = useHeroAndWater({
    remainingTodayBlocks: timelineModelData.remainingTodayBlocks,
    finishedTodayBlocks: timelineModelData.finishedTodayBlocks,
    prayers: props.prayers, prayersReady: props.prayersReady, calendarConnected: props.calendarConnected,
    nowMinutes: timelineModelData.nowMinutes,
    dailyRhythmPlan: props.dailyRhythmPlan, hydrationToday: props.hydrationToday,
    googleTasks: props.googleTasks, selectedTaskListId,
    habitBlocks,
    upNext: {
      todayCairoIso, activeTimeZone, lifeProfile: props.lifeProfile, travelState: props.travelState,
      medications: scheduledMeds, dayTasks: ringable, sunlightSessions: props.sunlightSessions,
    },
  });

  const propsRef = useRef(props);
  propsRef.current = props;
  const onToggleWaterSlot = useCallback((idx: number) => propsRef.current.onToggleWaterSlot(idx), []);
  const onToggleWaterReminders = useCallback(() => propsRef.current.onToggleWaterReminders(), []);
  const onRequestNotificationPermission = useCallback(() => propsRef.current.onRequestNotificationPermission(), []);
  const onTriggerTaskAlert = useCallback(
    (emoji: string, category: TaskSoundCategory, opts?: { bypassSanctuary?: boolean; privacyEmoji?: string }) =>
      propsRef.current.onTriggerTaskAlert(emoji, category, opts),
    []
  );
  const onToggleHabitToday = useCallback((id: string) => propsRef.current.onToggleHabitToday?.(id), []);
  const onToggleHabitStatus = useCallback((id: string) => propsRef.current.onToggleHabitStatus?.(id), []);
  const onToggleHabitLockMerge = useCallback((id: string) => propsRef.current.onToggleHabitLockMerge?.(id), []);
  const onToggleMedication = useCallback((id: string, doseTime24?: string) => propsRef.current.onToggleMedication(id, doseTime24), []);
  const onToggleMedicationDate = useCallback((id: string, dateIso: string) => propsRef.current.onToggleMedicationDate(id, dateIso), []);
  const onRefillMedication = useCallback(
    (id: string, newDoses: number, refillAlertDays?: number, mode?: 'set' | 'add') => propsRef.current.onRefillMedication(id, newDoses, refillAlertDays, mode),
    []
  );
  const onAddMedication = useCallback(
    (input: Parameters<DashboardViewProps['onAddMedication']>[0]) => propsRef.current.onAddMedication(input), []
  );
  // The edit form's unsourced date is only a guess from the stock: never saved as a course end.
  const onUpdateMedication = useCallback((p: MedicationActionProposal) =>
    propsRef.current.onUpdateMedication?.(p.courseEndSource ? p : { ...p, courseEndDate: undefined }), []);
  const onOpenAssistantWithPrompt = useCallback((prompt: string) => propsRef.current.onOpenAssistantWithPrompt(prompt), []);
  const onOpenPomodoro = useCallback(() => propsRef.current.onOpenPomodoro(), []);
  const onOpenAssistant = useCallback(() => propsRef.current.onOpenAssistant(), []);

  const applyTime24To12hPicker = useCallback((
    time24: string, setHour12: React.Dispatch<React.SetStateAction<number>>,
    setMinute: React.Dispatch<React.SetStateAction<string>>, setPeriod: React.Dispatch<React.SetStateAction<'AM' | 'PM'>>
  ) => {
    const match = time24.match(/^(\d{1,2}):(\d{2})$/);
    if (!match) return;
    const h24 = Number(match[1]); const min = Number(match[2]);
    setPeriod(h24 >= 12 ? 'PM' : 'AM');
    setHour12(h24 % 12 === 0 ? 12 : h24 % 12);
    setMinute(min === 0 ? '' : String(min).padStart(2, '0'));
  }, []);

  const habitForm = useHabitFormState({
    todayCairoIso, prayers: props.prayers, dailyRhythmPlan: props.dailyRhythmPlan,
    lifeProfile: props.lifeProfile, sunlightSessions: props.sunlightSessions, activeBlocks: timelineModelData.activeBlocks,
    habits: scheduledHabits,
  });
  const newEventForm = useNewEventFormState({
    activeTimeZone, todayCairoIso, prayers: props.prayers, dailyRhythmPlan: props.dailyRhythmPlan,
    lifeProfile: props.lifeProfile, activeBlocks: timelineModelData.activeBlocks,
  });
  const medForm = useMedicationFormState({
    prayers: props.prayers, dailyRhythmPlan: props.dailyRhythmPlan, lifeProfile: props.lifeProfile,
    activeBlocks: timelineModelData.activeBlocks,
  });

  const handleConfirmCreateGoogleEvent = async (titleOverride?: string) => {
    const title = (typeof titleOverride === 'string' ? titleOverride : newEventForm.newEvTitle).trim();
    if (!title) return;
    setSyncLoading(true);
    try {
      await props.onExecuteCalendarActions([{
        operation: 'create', calendarId: 'primary', title, dateIso: newEventForm.newEvDate,
        startTime24: newEventForm.newEventTime24, durationMinutes: newEventForm.newEvDuration, description: 'تم الإنشاء عبر لوحة إيقاع اليوم | DayRhythm',
      }]);
      newEventForm.setNewEventModalOpen(false); newEventForm.setNewEvConfirmStep(false); newEventForm.setNewEvTitle(''); newEventForm.setNewEvDuration(5);
    } finally { setSyncLoading(false); }
  };

  const handleConfirmDeleteGoogleEvent = async () => {
    if (!confirmDeleteGoogleEv) return;
    setSyncLoading(true);
    try {
      await props.onExecuteCalendarActions([{ operation: 'delete', eventId: confirmDeleteGoogleEv.id, calendarId: confirmDeleteGoogleEv.calendarId ?? 'primary', title: confirmDeleteGoogleEv.summary }]);
      setConfirmDeleteGoogleEv(null);
    } finally { setSyncLoading(false); }
  };

  const handleConfirmTaskMutation = async () => {
    if (!pendingTaskConfirmation) return;
    setSyncLoading(true);
    try {
      await props.onExecuteTaskActions([pendingTaskConfirmation]);
      if (pendingTaskConfirmation.operation === 'create') { setNewTaskTitle(''); setNewTaskDueIso(''); setNewTaskTime24(''); }
      setPendingTaskConfirmation(null);
    } finally { setSyncLoading(false); }
  };

  const handleConfirmAddGmailEvent = async () => {
    if (!pendingGmailEventConfirm) return;
    setSyncLoading(true);
    try {
      await props.onExecuteCalendarActions([pendingGmailEventConfirm.suggestedAction]);
      setAddedGmailIds((prev) => ({ ...prev, [pendingGmailEventConfirm.id]: true }));
      setPendingGmailEventConfirm(null);
    } finally { setSyncLoading(false); }
  };

  const handleConfirmScheduleCreative = async () => {
    if (!pendingCreativeCalendarConfirm) return;
    setSyncLoading(true);
    try { await props.onScheduleCreativeInCalendar(pendingCreativeCalendarConfirm); setPendingCreativeCalendarConfirm(null); } finally { setSyncLoading(false); }
  };

  const cardSurface = 'glass-card transition-colors duration-200 focus-within:border-[var(--border-active)]';

  return {
    ...props,
    onToggleWaterSlot, onToggleWaterReminders, onRequestNotificationPermission, onTriggerTaskAlert,
    onToggleHabitToday, onToggleHabitStatus, onToggleHabitLockMerge,
    onToggleMedication, onToggleMedicationDate, onRefillMedication, onAddMedication, onUpdateMedication, onOpenAssistantWithPrompt,
    onOpenPomodoro, onOpenAssistant,
    
    activeTimeZone, todayCairoIso, cardSurface,
    showTrash, setShowTrash, autoPlacedBlockStarts, setAutoPlacedBlockStarts, unplacedLocalBlockIds, setUnplacedLocalBlockIds,
    autoPlacedBlockDurations, tomorrowMoves,
    isSyncingAutoPlace, setIsSyncingAutoPlace, showSilentInbox, setShowSilentInbox, confirmCancelSanctuary, setConfirmCancelSanctuary,
    showGmailDrawer, setShowGmailDrawer, showTaskScheduleRow, setShowTaskScheduleRow, creatingTaskNow, setCreatingTaskNow,
    showAllCreative, setShowAllCreative, showPlannedHabits, setShowPlannedHabits,
    showHydrationSchedule, setShowHydrationSchedule, showWaterChart, setShowWaterChart,
    showMedChart, setShowMedChart, showSleepCheckinEdit, setShowSleepCheckinEdit, scheduleCardMode, setScheduleCardMode,
    confirmHeroCompleteId, setConfirmHeroCompleteId, timelineFilter, setTimelineFilter, selectedTaskListId, setSelectedTaskListId,
    syncLoading, setSyncLoading, confirmDeleteGoogleEv, setConfirmDeleteGoogleEv, pendingTaskConfirmation, setPendingTaskConfirmation,
    pendingGmailEventConfirm, setPendingGmailEventConfirm, pendingCreativeCalendarConfirm, setPendingCreativeCalendarConfirm,
    addedGmailIds, setAddedGmailIds, newTaskTitle, setNewTaskTitle, newTaskDueIso, setNewTaskDueIso, newTaskTime24, setNewTaskTime24,
    applyTime24To12hPicker,
    ...habitForm, ...newEventForm, ...medForm,
    handleConfirmCreateGoogleEvent, handleConfirmDeleteGoogleEvent, handleConfirmTaskMutation,
    handleConfirmAddGmailEvent, handleConfirmScheduleCreative,
    ...medSummary, ...timelineModelData, ...timelineMoves, ...heroAndWater,
    // DayTasks own the المهام tab: badge + header count must match them, not Google Tasks.
    dayTasks, taskAnchors, taskBusy, openTasksCount: countOpenTasks(allDayTasks), onDeleteDayTask: dayTasks.remove,
  };
}

export type DashboardController = ReturnType<typeof useDashboardController>;
