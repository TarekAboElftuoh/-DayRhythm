import { useRef } from 'react';
import { useAppCapsuleAndContext } from './useAppCapsuleAndContext';
import { useAppMiscHandlers } from './useAppMiscHandlers';
import { useBackupActions } from '../hooks/useBackupActions';
import { useAlarmSchedulerEffect } from './useAlarmSchedulerEffect';
import { useScreenShieldSyncEffect } from './useScreenShieldSyncEffect';
import { useNativeLiveStatusEffect } from './useNativeLiveStatusEffect';
import { useAndroidQuickActionsEffect } from './useAndroidQuickActionsEffect';
import { useCreativeHandlers } from './useCreativeHandlers';
import { useHabitHandlers } from './useHabitHandlers';
import { useTodayDefer } from './useTodayDefer';
import type { AppBaseState } from './useAppBaseState';
import type { AppSyncWorkspace } from './useAppSyncWorkspace';
import type { AppSyncCloud } from './useAppSyncCloud';
import type { AppScheduleAndWorkspaceActions } from './useAppScheduleAndWorkspaceActions';
import type { AppHealthActions } from './useAppHealthActions';

export function useAppDeviceAndCapsuleLayer(b: AppBaseState, p0: AppSyncWorkspace, p1: AppSyncCloud, p2: AppScheduleAndWorkspaceActions, p3: AppHealthActions) {
  const {
    setActiveTab, surfaceTheme, quietMode, quietUntilTs, adhanOverrideSilent, setAlarmRinging, 
    travelState, needsAuth, authUser, firebaseUser, firestoreSynced, deviceSettings, 
    setDeviceSettings, lifeProfile, setLifeProfile, nowTickMin, setActiveAudioAlert, 
    setPersistentAlert, clientIdRef, localWriteLockUntilRef, lastScheduledAlarmsJsonRef, 
    lastSyncedCloudAlarmsJsonRef, calendarEvents, weatherInfo, includePrayerAnchors,
    useOfflineDemo, activeLocation, activeTimeZone, todayCairoIso, prayers, todayCalendarMeta, 
    dailyRhythmPlan, tomorrowAlert, lowEnergyActive, sanctuaryOverrideUntilMs, activeSanctuary, 
    setSmartChargeAudioActive, targetCups, hydrationHistory, setHydrationHistory, medications, 
    setMedications, creativeActivities, setCreativeActivities, habits, setHabits, 
    waterRemindersEnabled, setWaterRemindersEnabled, appSettingsRef, updateAppSettings, 
    sunlightSettings, sunlightSessions, setNotificationPermission, acknowledgedBlockIdsRef, 
    memories, setMemories, shortcutHandledRef, streaks, setStreaks,
    selectedLogoId, setSelectedLogoId, capsulePrefs, setCapsulePrefs, showToast, ringableDayTasks, untimedDayTasksToday,
  } = b;
  const {
    emitCrossDeviceSync, handleAcknowledgeAudioAlert, triggerTaskAlert, handleSnoozeAlert,
    handleSetQuietMode, handleToggleQuiet, pushFullCloudBackupImmediately,
  } = p0;
  const {
    pushToTasksVaultImmediately,
  } = p1;
  const {
    freeSlotsToday, creativePlacements, liveBlocks, resolvedHabits, handleToggleComplete,
  } = p2;
  const {
    handleExecuteCalendarActions, handleLogWaterCup, handleToggleMedication, hydrationToday, 
    settingsAlarmEpoch,
  } = p3;

  const {
    handleAddCreativeActivity,
    handleDeleteCreativeActivity,
    handleScheduleCreativeInCalendar,
    handleExecuteCreativeActions,
  } = useCreativeHandlers({
    activeTimeZone,
    setCreativeActivities,
    pushToTasksVaultImmediately,
    pushFullCloudBackupImmediately,
    handleExecuteCalendarActions,
    showToast,
  });

  const {
    handleAddHabit, handleUpdateHabit, handleToggleHabitToday, handleDeleteHabit, handleToggleHabitStatus,
    handleToggleHabitLockMerge, handleExecuteHabitActions,
  } = useHabitHandlers({
    activeTimeZone,
    habitsRef: b.habitsRef, lifeProfileRef: b.lifeProfileRef, updateLifeProfileLocal: b.updateLifeProfileLocal, dailyRhythmPlan,
    setHabits,
    pushToTasksVaultImmediately,
    pushFullCloudBackupImmediately,
    showToast,
    lastServerFieldsRef: b.lastServerFieldsRef,
  });
  useTodayDefer(b, { liveBlocks, resolvedHabits, updateHabit: handleUpdateHabit });

  const {
    isStartingPermanentLink, permanentLinkHintDismissed, setPermanentLinkHintDismissed,
    handleStartPermanentLink, handleToggleWaterReminders, handleRequestNotificationPermission,
    handleDismissTwoWay, handleToggleDailyCommitmentStreak,
  } = useAppMiscHandlers({
    authUser,
    appSettingsRef,
    updateAppSettings,
    showToast,
    setNotificationPermission,
    setWaterRemindersEnabled,
    setSmartChargeAudioActive,
    setActiveAudioAlert,
    setPersistentAlert,
    setAlarmRinging,
    emitCrossDeviceSync,
    shortcutHandledRef,
    setActiveTab,
    handleLogWaterCup,
    setStreaks,
    handleSetQuietMode,
    onOpenFocus: () => b.setIsPomodoroModalOpen(true),
    localWriteLockUntilRef,
    pushToTasksVaultImmediately,
    pushFullCloudBackupImmediately,
  });

  const {
    nextMedicationQuick,
    hasDailyWirdHabit,
    nextActiveBlock,
    habitBlocks,
    capsuleTimerState,
    assistantContextSummary,
  } = useAppCapsuleAndContext({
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
    dayTasks: ringableDayTasks,
    untimedDayTasks: untimedDayTasksToday,
    creativeActivities,
    memories,
    liveBlocks,
    resolvedHabits,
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
  });

  // Feature #4: One-Click Full JSON Backup Export & Restore (zero OAuth tokens or secrets!)
  const { handleExportBackupJson, handleImportBackupJson } = useBackupActions({
    activeTimeZone, adhanOverrideSilent, capsulePrefs, creativeActivities, habits,
    deviceSettings, firebaseUser, firestoreSynced, hydrationHistory, lifeProfile,
    localWriteLockUntilRef, medications, memories, pushFullCloudBackupImmediately,
    pushToTasksVaultImmediately, quietMode, selectedLogoId, setCapsulePrefs,
    setCreativeActivities, setHabits, setDeviceSettings, setHydrationHistory,
    setLifeProfile, setMedications, setMemories, setSelectedLogoId, setStreaks,
    showToast, streaks, surfaceTheme, targetCups, travelState,
    setTravelState: b.setTravelState, completedOverrides: b.completedOverrides,
    setCompletedOverrides: b.setCompletedOverrides, pomodoro: b.pomodoro, setPomodoro: b.setPomodoro,
  });

  // Confirm hydration, medication, snooze & Android background quick actions (Windows Screen 2, Android Notifications, Desktop Capsule)
  useAndroidQuickActionsEffect({
    activeTimeZone,
    firebaseUser,
    authUser,
    nextMedicationQuick,
    clientIdRef,
    persistentAlertRef: b.persistentAlertRef,
    handleLogWaterCup,
    handleToggleMedication,
    onCompleteDayTask: (id) => b.dayTasks.patch(id, { completed: true }),
    onUpsertDayTask: b.dayTasks.upsert,
    onToggleQuiet: handleToggleQuiet,
    onCompleteBlock: (id) => handleToggleComplete(id, true),
    handleSnoozeAlert, handleAcknowledgeAudioAlert, triggerTaskAlert, emitCrossDeviceSync,
    setActiveAudioAlert, setPersistentAlert, setAlarmRinging, setSmartChargeAudioActive,
    showToast, hydrationLoaded: hydrationHistory.length > 0,
    soundRepeats: lifeProfile.soundRepeats, ringPauseSeconds: lifeProfile.ringPauseSeconds,
    vibrateSoundFamilies: lifeProfile.vibrateSoundFamilies,
  });

  const lastPushedLiveStatusRef = useRef<string>('');
  useNativeLiveStatusEffect({
    capsuleTimerState, deviceSettings, hydrationToday, targetCups, dailyRhythmPlan,
    medications, prayers, nextActiveBlock, activeTimeZone, liveBlocks, habitBlocks,
    sunlightSessions, lifeProfile, pomodoro: b.pomodoro, acknowledgedBlockIdsRef, lastPushedLiveStatusRef,
  });

  useAlarmSchedulerEffect({
    location: activeLocation,
    activeTimeZone,
    todayCairoIso,
    lifeProfile,
    dailyRhythmPlan,
    quietMode,
    quietUntilTs,
    adhanOverrideSilent,
    sanctuaryOverrideUntilMs,
    lowEnergyActive,
    includePrayerAnchors,
    prayers,
    sunlightSettings,
    sunlightSessions,
    waterRemindersEnabled,
    hydrationToday,
    targetCups,
    travelState,
    medications,
    liveBlocks,
    dayTasks: ringableDayTasks,
    habits,
    resolvedHabits,
    firebaseUser,
    needsAuth,
    settingsAlarmEpoch,
    clientIdRef,
    snoozeTimersRef: b.snoozeTimersRef,
    closeHabitAlert: p0.closeHabitAlert,
    lastScheduledAlarmsJsonRef,
    lastSyncedCloudAlarmsJsonRef,
  });

  useScreenShieldSyncEffect({
    bedtimeMin: dailyRhythmPlan.bedtimeMin,
    wakeMin: dailyRhythmPlan.wakeMin,
    activeTimeZone,
    nowTickMin,
  });

  // assistantContextSummary moved to useAppCapsuleAndContext


  return {
    handleAddCreativeActivity, handleDeleteCreativeActivity, handleScheduleCreativeInCalendar, 
    handleExecuteCreativeActions, handleAddHabit, handleUpdateHabit, handleToggleHabitToday, 
    handleDeleteHabit, handleToggleHabitStatus, handleToggleHabitLockMerge, handleExecuteHabitActions, isStartingPermanentLink, 
    permanentLinkHintDismissed, setPermanentLinkHintDismissed, handleStartPermanentLink, 
    handleToggleWaterReminders, handleRequestNotificationPermission, 
    handleDismissTwoWay, handleToggleDailyCommitmentStreak, nextMedicationQuick, hasDailyWirdHabit, 
    capsuleTimerState, assistantContextSummary, handleExportBackupJson, handleImportBackupJson,
  };
}

export type AppDeviceAndCapsuleLayer = ReturnType<typeof useAppDeviceAndCapsuleLayer>;
