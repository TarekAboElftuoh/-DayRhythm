import { useCallback, useMemo, useRef, useState } from 'react';
import type React from 'react';
import type {
  CreativeActivityPlacement,
  DynamicHabit,
  DynamicHabitAnchor,
  DynamicHabitStatus,
  GmailDigestItem,
  GoogleCalendarEventItem,
  HabitCadence,
  MedicationActionProposal,
  MedicationFastingPolicy,
  MedicationItem,
  SunlightSessionId,
  TaskActionProposal,
  TaskSoundCategory,
} from '../../types/dayrhythm';
import { formatTime24To12h, getDateIsoInTimeZone } from '../../engines/prayerEngine';
import {
  buildLockedIntervalsAndBlocks, checkSmartScheduleConflict, getHabitAnchorWindow, selectTimedDayTasksToday,
} from '../../engines/lifeRhythmEngine';
import type { DashboardViewProps } from './types';
import { useMedicationsSummary } from './useMedicationsSummary';
import { useTimelineModel } from './useTimelineModel';
import { useTimelineMoves } from './useTimelineMoves';
import { useHeroAndWater } from './useHeroAndWater';
import { countOpenTasks } from './useDayTasks';
import { habitPlacementsToBlocks } from '../../app/habitUpcoming';
import { buildMedLockedIntervals, findLockedAt, t24ToMin } from './medLockedAnchors';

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
  const [habitModalOpen, setHabitModalOpen] = useState(false);
  const [editingHabitId, setEditingHabitId] = useState<string | null>(null);
  const [habitTitle, setHabitTitle] = useState('');
  const [habitStatus, setHabitStatus] = useState<DynamicHabitStatus>('active');
  const [habitAnchor, setHabitAnchor] = useState<DynamicHabitAnchor>('sunrise-light');
  const [habitDurationMin, setHabitDurationMin] = useState<number>(30);
  const [habitDaysOfWeek, setHabitDaysOfWeek] = useState<number[]>([]);
  const [habitSkipOnFasting, setHabitSkipOnFasting] = useState<boolean>(false);
  const [habitCadence, setHabitCadence] = useState<HabitCadence>('daily');
  const [habitDayOfMonth, setHabitDayOfMonth] = useState<number>(1);
  const [habitBiweeklyStartIso, setHabitBiweeklyStartIso] = useState<string>('');
  /** '' = anchor mode; HH:MM = fixed-time mode. */
  const [habitFixedTime24, setHabitFixedTime24] = useState<string>('');
  const [showHydrationSchedule, setShowHydrationSchedule] = useState(false);
  const [meetingPickerOpen, setMeetingPickerOpen] = useState(false);
  const [showWaterChart, setShowWaterChart] = useState(false);
  const [showMedChart, setShowMedChart] = useState(false);
  const [pendingDeleteMed, setPendingDeleteMed] = useState<MedicationItem | null>(null);
  const [deleteMedStep, setDeleteMedStep] = useState<1 | 2>(1);
  const [deleteMedConfirmed, setDeleteMedConfirmed] = useState(false);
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
  const [newEventModalOpen, setNewEventModalOpen] = useState(false);
  const [newEvTitle, setNewEvTitle] = useState('');
  const [newEvDate, setNewEvDate] = useState(() => getDateIsoInTimeZone(activeTimeZone));
  const [newEvHour12, setNewEvHour12] = useState<number>(4);
  const [newEvMinute, setNewEvMinute] = useState<string>('');
  const [newEvPeriod, setNewEvPeriod] = useState<'AM' | 'PM'>('PM');
  const [newEvDuration, setNewEvDuration] = useState<number>(5);
  const [newEvConfirmStep, setNewEvConfirmStep] = useState(false);
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDueIso, setNewTaskDueIso] = useState('');
  const [newTaskTime24, setNewTaskTime24] = useState('');
  const [showAddMedForm, setShowAddMedForm] = useState(false);
  const [showMedAdvanced, setShowMedAdvanced] = useState(false);
  const [showEditMedAdvanced, setShowEditMedAdvanced] = useState(false);
  const [editingMedId, setEditingMedId] = useState<string | null>(null);
  const [editMedName, setEditMedName] = useState('');
  const [editMedHour12, setEditMedHour12] = useState<number>(8);
  const [editMedMinute, setEditMedMinute] = useState<string>('00');
  const [editMedPeriod, setEditMedPeriod] = useState<'AM' | 'PM'>('AM');
  const [editMedTimes24, setEditMedTimes24] = useState<string[]>([]);
  const [editMedDaysOfWeek, setEditMedDaysOfWeek] = useState<number[]>([]);
  const [editMedFastingPolicy, setEditMedFastingPolicy] = useState<MedicationFastingPolicy>('auto-nearest');
  const [editMedNote, setEditMedNote] = useState('');
  const [editMedCourseEnd, setEditMedCourseEnd] = useState('');
  const [editMedRemainingDoses, setEditMedRemainingDoses] = useState('');
  const [editMedRefillAlertDays, setEditMedRefillAlertDays] = useState<number>(3);
  const [newMedName, setNewMedName] = useState('');
  const [newMedHour12, setNewMedHour12] = useState<number>(8);
  const [newMedMinute, setNewMedMinute] = useState<string>('');
  const [newMedPeriod, setNewMedPeriod] = useState<'AM' | 'PM'>('AM');
  const [newMedTimes24, setNewMedTimes24] = useState<string[]>([]);
  const [newMedDaysOfWeek, setNewMedDaysOfWeek] = useState<number[]>([]);
  const [newMedFastingPolicy, setNewMedFastingPolicy] = useState<MedicationFastingPolicy>('auto-nearest');
  const [newMedNote, setNewMedNote] = useState('');
  const [newMedCourseEnd, setNewMedCourseEnd] = useState('');
  const [newMedRemainingDoses, setNewMedRemainingDoses] = useState('');
  const [newMedRefillAlertDays, setNewMedRefillAlertDays] = useState<number>(3);
  const [newMedSyncCalendar, setNewMedSyncCalendar] = useState(true);
  const [editingStockMedId, setEditingStockMedId] = useState<string | null>(null);
  const [editStockDosesInput, setEditStockDosesInput] = useState<string>('');
  const [editStockAlertDays, setEditStockAlertDays] = useState<number>(3);
  const [purchaseMedId, setPurchaseMedId] = useState<string | null>(null);
  const [purchaseAddDoses, setPurchaseAddDoses] = useState<string>('30');
  const [purchaseMode, setPurchaseMode] = useState<'add' | 'set'>('add');
  const [purchaseAlertDays, setPurchaseAlertDays] = useState<number>(3);

  const medSummary = useMedicationsSummary({
    medications: props.medications, prayers: props.prayers, dailyRhythmPlan: props.dailyRhythmPlan,
    todayCairoIso, activeTimeZone,
  });

  const openPurchaseRestockForm = (med: MedicationItem) => {
    if (purchaseMedId === med.id) { setPurchaseMedId(null); return; }
    setPurchaseMedId(med.id);
    setPurchaseAddDoses(String(med.totalDoses && med.totalDoses > 0 ? med.totalDoses : 30));
    setPurchaseMode('add');
    setPurchaseAlertDays(med.refillAlertDays ?? 3);
  };

  const dayTasks = props.dayTasks;
  const timedDayTasks = useMemo(
    () => selectTimedDayTasksToday(dayTasks.tasks, todayCairoIso),
    [dayTasks.tasks, todayCairoIso]
  );
  // Same anchor source as الجدول: prayers + sleep only (advisory whisper in the task time scrub).
  const taskAnchors = useMemo(
    () => buildLockedIntervalsAndBlocks(props.prayers, props.dailyRhythmPlan, props.lifeProfile).collisionIntervals
      .filter((i) => i.kind === 'prayer' || i.kind === 'sleep'),
    [props.prayers, props.dailyRhythmPlan, props.lifeProfile]
  );

  const timelineModelData = useTimelineModel({
    dayTasks: timedDayTasks,
    blocks: props.blocks, prayers: props.prayers, dailyRhythmPlan: props.dailyRhythmPlan,
    lifeProfile: props.lifeProfile, habits: props.habits ?? [], medications: props.medications ?? [], googleTasks: props.googleTasks,
    calendarEvents: props.calendarEvents, todayCairoIso,
    todayWeekday: medSummary.last7CairoDays[medSummary.last7CairoDays.length - 1]?.weekdayNum,
    activeTimeZone, language: props.language, timelineFilter, autoPlacedBlockStarts, autoPlacedBlockDurations, unplacedLocalBlockIds,
    sunSessions: props.sunlightSessions,
  });

  const timelineMoves = useTimelineMoves({
    todayCairoIso, calendarConnected: props.calendarConnected, setIsSyncingAutoPlace,
    setAutoPlacedBlockStarts, setAutoPlacedBlockDurations, setUnplacedLocalBlockIds, onUpdateHabit: props.onUpdateHabit,
    onExecuteCalendarActions: props.onExecuteCalendarActions, onExecuteTaskActions: props.onExecuteTaskActions,
    onPatchDayTask: dayTasks.patch,
  });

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
  const onToggleMedication = useCallback((id: string, doseTime24?: string) => propsRef.current.onToggleMedication(id, doseTime24), []);
  const onToggleMedicationDate = useCallback((id: string, dateIso: string) => propsRef.current.onToggleMedicationDate(id, dateIso), []);
  const onRefillMedication = useCallback(
    (id: string, newDoses: number, refillAlertDays?: number) => propsRef.current.onRefillMedication(id, newDoses, refillAlertDays),
    []
  );
  const onUpdateMedication = useCallback((p: MedicationActionProposal) => propsRef.current.onUpdateMedication?.(p), []);
  const onOpenAssistantWithPrompt = useCallback((prompt: string) => propsRef.current.onOpenAssistantWithPrompt(prompt), []);
  const onToggleAdhanOverrideSilent = useCallback(() => propsRef.current.onToggleAdhanOverrideSilent(), []);
  const onTestAdhanChime = useCallback(() => propsRef.current.onTestAdhanChime(), []);
  const onOpenPomodoro = useCallback(() => propsRef.current.onOpenPomodoro(), []);
  const onOpenAssistant = useCallback(() => propsRef.current.onOpenAssistant(), []);
  const onSnoozeSunlight = useCallback((id: SunlightSessionId) => propsRef.current.onSnoozeSunlight?.(id), []);
  const onSunlightSessionEnd = useCallback(
    (id: SunlightSessionId) => propsRef.current.onSunlightSessionEnd?.(id),
    []
  );
  const stableSnoozeSunlight = props.onSnoozeSunlight ? onSnoozeSunlight : undefined;
  const stableSunlightSessionEnd = props.onSunlightSessionEnd ? onSunlightSessionEnd : undefined;
  const openNewHabitModal = useCallback(() => {
    setEditingHabitId(null); setHabitTitle(''); setHabitStatus('active'); setHabitAnchor('sunrise-light');
    setHabitDurationMin(30); setHabitDaysOfWeek([]); setHabitSkipOnFasting(false); setHabitCadence('daily');
    setHabitDayOfMonth(Number(todayCairoIso.slice(8, 10)) || 1); setHabitBiweeklyStartIso(todayCairoIso);
    setHabitFixedTime24(''); setHabitModalOpen(true);
  }, [todayCairoIso]);
  const openEditHabitModal = useCallback((h: DynamicHabit) => {
    setEditingHabitId(h.id); setHabitTitle(h.title); setHabitStatus(h.status); setHabitAnchor(h.anchor);
    setHabitDurationMin(h.durationMin || 30); setHabitDaysOfWeek(Array.isArray(h.daysOfWeek) ? h.daysOfWeek : []);
    setHabitSkipOnFasting(Boolean(h.skipOnFasting));
    setHabitCadence(h.cadence ?? (h.daysOfWeek && h.daysOfWeek.length > 0 ? 'weekly' : 'daily'));
    setHabitDayOfMonth(h.dayOfMonth ?? (Number(todayCairoIso.slice(8, 10)) || 1));
    setHabitBiweeklyStartIso(h.biweeklyStartIso ?? todayCairoIso);
    setHabitFixedTime24(h.fixedTime24 ?? ''); setHabitModalOpen(true);
  }, [todayCairoIso]);

  const newEventTime24 = useMemo(() => {
    let h24 = newEvHour12 % 12;
    if (newEvPeriod === 'PM') h24 += 12;
    const clampedMin = Math.max(0, Math.min(59, Math.round(Number(newEvMinute) || 0)));
    return `${String(h24).padStart(2, '0')}:${String(clampedMin).padStart(2, '0')}`;
  }, [newEvHour12, newEvMinute, newEvPeriod]);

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

  const newMedCurrentTime24 = useMemo(() => {
    let h24 = newMedHour12 % 12;
    if (newMedPeriod === 'PM') h24 += 12;
    const clampedMin = Math.max(0, Math.min(59, Math.round(Number(newMedMinute) || 0)));
    return `${String(h24).padStart(2, '0')}:${String(clampedMin).padStart(2, '0')}`;
  }, [newMedHour12, newMedMinute, newMedPeriod]);

  const newEventConflict = useMemo(() => {
    if (!newEventModalOpen) return { hasConflict: false, warnings: [] as string[], suggestedTime24: null, suggestedTime12Ar: null };
    return checkSmartScheduleConflict({
      time24: newEventTime24, durationMinutes: Math.max(0, Math.min(480, Math.round(newEvDuration ?? 0))),
      dateIso: newEvDate, prayers: props.prayers, plan: props.dailyRhythmPlan, profile: props.lifeProfile,
      occupiedBlocks: newEvDate === todayCairoIso ? timelineModelData.activeBlocks : [],
    });
  }, [newEventModalOpen, newEventTime24, newEvDuration, newEvDate, props.prayers, props.dailyRhythmPlan, props.lifeProfile, todayCairoIso, timelineModelData.activeBlocks]);

  // Same formula as Add Event; only evaluated in Fixed Time mode while the habit modal is open.
  const habitConflict = useMemo(() => {
    const boundMin = habitFixedTime24 || habitAnchor === 'any-free-slot' ? null : getHabitAnchorWindow(habitAnchor, props.prayers, props.dailyRhythmPlan, props.lifeProfile, props.sunlightSessions)?.ideal ?? null;
    const time24 = habitFixedTime24 || (boundMin == null ? '' : `${String(Math.floor((boundMin % 1440) / 60)).padStart(2, '0')}:${String(Math.round(boundMin) % 60).padStart(2, '0')}`);
    if (!habitModalOpen || !time24) return { hasConflict: false, warnings: [] as string[], suggestedTime24: null, suggestedTime12Ar: null };
    return checkSmartScheduleConflict({
      time24, durationMinutes: Math.max(0, Math.min(480, Math.round(habitDurationMin ?? 0))),
      dateIso: todayCairoIso, prayers: props.prayers, plan: props.dailyRhythmPlan, profile: props.lifeProfile,
      occupiedBlocks: timelineModelData.activeBlocks,
    });
  }, [habitModalOpen, habitFixedTime24, habitAnchor, habitDurationMin, todayCairoIso, props.prayers, props.dailyRhythmPlan, props.lifeProfile, props.sunlightSessions, timelineModelData.activeBlocks]);

  const newMedConflict = useMemo(() => {
    if (!showAddMedForm) return { hasConflict: false, warnings: [] as string[], suggestedTime24: null, suggestedTime12Ar: null };
    const timesToCheck = newMedTimes24.length > 0 ? newMedTimes24 : [newMedCurrentTime24];
    const allWarnings: string[] = []; let firstSuggested24: string | null = null; let firstSuggested12: string | null = null;
    for (const t24 of timesToCheck) {
      const res = checkSmartScheduleConflict({
        time24: t24, durationMinutes: 15, daysOfWeek: newMedDaysOfWeek, isOralMedication: true,
        prayers: props.prayers, plan: props.dailyRhythmPlan, profile: props.lifeProfile, occupiedBlocks: timelineModelData.activeBlocks,
      });
      if (res.hasConflict) {
        for (const w of res.warnings) {
          const prefixed = timesToCheck.length > 1 ? `(${formatTime24To12h(t24, props.language)}) ${w}` : w;
          if (!allWarnings.includes(prefixed)) allWarnings.push(prefixed);
        }
        if (!firstSuggested24 && res.suggestedTime24) { firstSuggested24 = res.suggestedTime24; firstSuggested12 = res.suggestedTime12Ar; }
      }
    }
    return { hasConflict: allWarnings.length > 0, warnings: allWarnings, suggestedTime24: firstSuggested24, suggestedTime12Ar: firstSuggested12 };
  }, [showAddMedForm, newMedTimes24, newMedCurrentTime24, newMedDaysOfWeek, props.prayers, props.dailyRhythmPlan, props.lifeProfile, timelineModelData.activeBlocks, props.language]);

  const editMedCurrentTime24 = useMemo(() => {
    let h24 = editMedHour12 % 12;
    if (editMedPeriod === 'PM') h24 += 12;
    const clampedMin = Math.max(0, Math.min(59, Math.round(Number(editMedMinute) || 0)));
    return `${String(h24).padStart(2, '0')}:${String(clampedMin).padStart(2, '0')}`;
  }, [editMedHour12, editMedMinute, editMedPeriod]);

  // Locked anchors (obligatory prayers + sleep + isHardBlock events) that medication doses must not land in.
  const medLockedIntervals = useMemo(
    () => buildMedLockedIntervals(props.prayers, props.dailyRhythmPlan, props.lifeProfile, timelineModelData.activeBlocks),
    [props.prayers, props.dailyRhythmPlan, props.lifeProfile, timelineModelData.activeBlocks]
  );

  const findMedLockedConflict = (times: string[]): { time24: string; anchorLabel: string } | null => {
    for (const t24 of times) {
      const min = t24ToMin(t24);
      const hit = min === null ? null : findLockedAt(min, medLockedIntervals);
      if (hit) return { time24: t24, anchorLabel: hit.labelAr };
    }
    return null;
  };

  const newMedLockedConflict = showAddMedForm
    ? findMedLockedConflict(newMedTimes24.length > 0 ? newMedTimes24 : [newMedCurrentTime24])
    : null;
  const editMedLockedConflict = findMedLockedConflict(
    editMedTimes24.length > 0 ? editMedTimes24 : [editMedCurrentTime24]
  );

  const handleConfirmCreateGoogleEvent = async (titleOverride?: string) => {
    const title = (typeof titleOverride === 'string' ? titleOverride : newEvTitle).trim();
    if (!title) return;
    setSyncLoading(true);
    try {
      await props.onExecuteCalendarActions([{
        operation: 'create', calendarId: 'primary', title, dateIso: newEvDate,
        startTime24: newEventTime24, durationMinutes: newEvDuration, description: 'تم الإنشاء عبر لوحة إيقاع اليوم | DayRhythm',
      }]);
      setNewEventModalOpen(false); setNewEvConfirmStep(false); setNewEvTitle(''); setNewEvDuration(5);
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
    onToggleHabitToday, onToggleHabitStatus, openNewHabitModal, openEditHabitModal,
    onToggleMedication, onToggleMedicationDate, onRefillMedication, onUpdateMedication, onOpenAssistantWithPrompt,
    onToggleAdhanOverrideSilent, onTestAdhanChime, onOpenPomodoro, onOpenAssistant,
    onSnoozeSunlight: stableSnoozeSunlight, onSunlightSessionEnd: stableSunlightSessionEnd,
    activeTimeZone, todayCairoIso, cardSurface,
    showTrash, setShowTrash, autoPlacedBlockStarts, setAutoPlacedBlockStarts, unplacedLocalBlockIds, setUnplacedLocalBlockIds,
    isSyncingAutoPlace, setIsSyncingAutoPlace, showSilentInbox, setShowSilentInbox, confirmCancelSanctuary, setConfirmCancelSanctuary,
    showGmailDrawer, setShowGmailDrawer, showTaskScheduleRow, setShowTaskScheduleRow, creatingTaskNow, setCreatingTaskNow,
    showAllCreative, setShowAllCreative, showPlannedHabits, setShowPlannedHabits, habitModalOpen, setHabitModalOpen,
    editingHabitId, setEditingHabitId, habitTitle, setHabitTitle, habitStatus, setHabitStatus, habitAnchor, setHabitAnchor,
    habitDurationMin, setHabitDurationMin, habitDaysOfWeek, setHabitDaysOfWeek, habitSkipOnFasting, setHabitSkipOnFasting,
    habitCadence, setHabitCadence, habitDayOfMonth, setHabitDayOfMonth, habitBiweeklyStartIso, setHabitBiweeklyStartIso,
    habitFixedTime24, setHabitFixedTime24, habitConflict,
    showHydrationSchedule, setShowHydrationSchedule, meetingPickerOpen, setMeetingPickerOpen, showWaterChart, setShowWaterChart,
    showMedChart, setShowMedChart, pendingDeleteMed, setPendingDeleteMed, deleteMedStep, setDeleteMedStep,
    deleteMedConfirmed, setDeleteMedConfirmed, showSleepCheckinEdit, setShowSleepCheckinEdit, scheduleCardMode, setScheduleCardMode,
    confirmHeroCompleteId, setConfirmHeroCompleteId, timelineFilter, setTimelineFilter, selectedTaskListId, setSelectedTaskListId,
    syncLoading, setSyncLoading, confirmDeleteGoogleEv, setConfirmDeleteGoogleEv, pendingTaskConfirmation, setPendingTaskConfirmation,
    pendingGmailEventConfirm, setPendingGmailEventConfirm, pendingCreativeCalendarConfirm, setPendingCreativeCalendarConfirm,
    addedGmailIds, setAddedGmailIds, newEventModalOpen, setNewEventModalOpen, newEvTitle, setNewEvTitle,
    newEvDate, setNewEvDate, newEvHour12, setNewEvHour12, newEvMinute, setNewEvMinute, newEvPeriod, setNewEvPeriod,
    newEvDuration, setNewEvDuration, newEvConfirmStep, setNewEvConfirmStep, newTaskTitle, setNewTaskTitle,
    newTaskDueIso, setNewTaskDueIso, newTaskTime24, setNewTaskTime24, showAddMedForm, setShowAddMedForm,
    showMedAdvanced, setShowMedAdvanced, showEditMedAdvanced, setShowEditMedAdvanced, editingMedId, setEditingMedId,
    editMedName, setEditMedName, editMedHour12, setEditMedHour12, editMedMinute, setEditMedMinute, editMedPeriod, setEditMedPeriod,
    editMedTimes24, setEditMedTimes24, editMedDaysOfWeek, setEditMedDaysOfWeek, editMedFastingPolicy, setEditMedFastingPolicy,
    editMedNote, setEditMedNote, editMedCourseEnd, setEditMedCourseEnd, editMedRemainingDoses, setEditMedRemainingDoses,
    editMedRefillAlertDays, setEditMedRefillAlertDays, newMedName, setNewMedName, newMedHour12, setNewMedHour12,
    newMedMinute, setNewMedMinute, newMedPeriod, setNewMedPeriod, newMedTimes24, setNewMedTimes24,
    newMedDaysOfWeek, setNewMedDaysOfWeek, newMedFastingPolicy, setNewMedFastingPolicy, newMedNote, setNewMedNote,
    newMedCourseEnd, setNewMedCourseEnd, newMedRemainingDoses, setNewMedRemainingDoses, newMedRefillAlertDays, setNewMedRefillAlertDays,
    newMedSyncCalendar, setNewMedSyncCalendar, editingStockMedId, setEditingStockMedId, editStockDosesInput, setEditStockDosesInput,
    editStockAlertDays, setEditStockAlertDays, purchaseMedId, setPurchaseMedId, purchaseAddDoses, setPurchaseAddDoses,
    purchaseMode, setPurchaseMode, purchaseAlertDays, setPurchaseAlertDays,
    openPurchaseRestockForm, newEventTime24, applyTime24To12hPicker, newMedCurrentTime24, newEventConflict, newMedConflict,
    medLockedIntervals, newMedLockedConflict, editMedLockedConflict,
    handleConfirmCreateGoogleEvent, handleConfirmDeleteGoogleEvent, handleConfirmTaskMutation,
    handleConfirmAddGmailEvent, handleConfirmScheduleCreative,
    ...medSummary, ...timelineModelData, ...timelineMoves, ...heroAndWater,
    // DayTasks own the المهام tab: badge + header count must match them, not Google Tasks.
    dayTasks, taskAnchors, openTasksCount: countOpenTasks(dayTasks.tasks),
  };
}

export type DashboardController = ReturnType<typeof useDashboardController>;
