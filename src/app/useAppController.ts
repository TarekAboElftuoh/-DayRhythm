import { useEffect } from 'react';
import { useAppBaseState } from './useAppBaseState';
import { useAppSyncWorkspace } from './useAppSyncWorkspace';
import { useAppSyncCloud } from './useAppSyncCloud';
import { useAppScheduleAndWorkspaceActions } from './useAppScheduleAndWorkspaceActions';
import { useAppHealthActions } from './useAppHealthActions';
import { useAppDeviceAndCapsuleLayer } from './useAppDeviceAndCapsuleLayer';
import { useUpdatesAndSignOut } from './useUpdatesAndSignOut';
import { useBatteryGuardHandlers } from './useBatteryGuardHandlers';
import { useWidgetBridgeEffect } from './useWidgetBridgeEffect';
import { onWidgetDeepLinkNav } from '../services/widgetDeepLinkBus';
import { useVibrateFamilies } from './useVibrateFamilies';

export function useAppController() {
  const b = useAppBaseState();
  const sw = useAppSyncWorkspace(b);
  const sc = useAppSyncCloud(b, sw);
  const sa = useAppScheduleAndWorkspaceActions(b, sw, sc);
  const ha = useAppHealthActions(b, sw, sc, sa);
  const dc = useAppDeviceAndCapsuleLayer(b, sw, sc, sa, ha);

  const {
    activeTab, hasOpenedAssistantRef, language, setLanguage, 
    includeBiweeklyPcCleanup, surfaceTheme, quietMode, quietRemainingSec, stealthAudioOnly, 
    setStealthAudioOnly, adhanOverrideSilent, syncTier, setSyncTier, periodicRituals, travelState, 
    needsAuth, authUser, firestoreSynced, googleDriveSynced, isSyncingGoogleDrive, syncPulseSeq, isLoggingIn, 
    deviceSettings, lifeProfile, fastingOverride, isLifeProfileModalOpen, 
    setIsLifeProfileModalOpen, isDetectingGps, locationResolutionState, googleLinkState, googleLastSyncedIso, workspaceTokenExpired, 
    isCheckingUpdates, availableUpdate, setAvailableUpdate, silentNotifications, activeAudioAlert, 
    persistentAlert, setPersistentAlert, wsConnected, lastDeletedWorkspaceItem, 
    setLastDeletedWorkspaceItem, calendarList, calendarEvents, loadingEvents,
    weatherInfo, gmailDigest, gmailScannedCount, loadingGmail,
    gmailNeedsReauth, gmailError, chatMessages, setChatMessages, includePrayerAnchors, 
    useOfflineDemo, setUseOfflineDemo, activeLocation, activeTimeZone, todayCairoIso,
    dayTasks, prayers, todayCalendarMeta, dailyRhythmPlan, tomorrowAlert, lowEnergyActive, 
    activeOneTimeSilenceMinutes, activeSanctuary, handleCancelActiveSanctuaryEarly, 
    lastDeletedBlock, shakeUndoSecondsLeft, toastMessage, toastTone, showToast, tombstones, batteryGuard,
    phoneChargeLimitPct, phoneBattery, phoneChargeAlertDismissed, setPhoneChargeAlertDismissed, 
    smartChargeAudioActive, smartChargeAlertEnabled, smartChargeKeepUntilUnplugged, 
    handleSelectTab, hydrationHistory, medications, habits, waterRemindersEnabled, sunMode, 
    themeWaveDirection, handleToggleIncludePrayerAnchors, sunlightSettings, 
    handleUpdateSunlightSettings, sunlightSessions, notificationPermission, 
    memories, pendingAssistantPrompt, setPendingAssistantPrompt,
    streaks, pomodoro, setPomodoro, isTravelModalOpen, setIsTravelModalOpen, 
    isPomodoroModalOpen, setIsPomodoroModalOpen, isLogoPickerOpen, 
    setIsLogoPickerOpen, selectedLogoId, capsulePrefs, activeBrandLogo, 
    handleUpdatePhoneChargeLimit, handleClearSilentNotifications,
  } = b;
  const {
    handleAcknowledgeAudioAlert, triggerTaskAlert, handleSnoozeAlert, handleSetQuietMode, handleToggleQuiet,
    gmailLastSyncedIso, fetchGmailDigest, refreshWorkspace,
    handleRefreshWorkspaceToken, handleToggleSunMode, pushFullCloudBackupImmediately, 
    permanentLinkActive,
  } = sw;
  const {
    pushToTasksVaultImmediately,
  } = sc;
  const {
    handleSaveCloudApiUrl, handleUpdateCapsulePrefs, handleSelectBrandLogo, handleResetBrandLogo, 
    handleChangeFastingOverride, handleToggleSurfaceTheme, handleUpdateDeviceSettings, 
    handleUpdateLifeProfile, handleQuickUpdateWeight, handleToggleLowEnergyToday, 
    handleUpdateSoundRepeat, handleLogSleepQuality, handleOpenAssistantWithPrompt, handleAddMemory, 
    handleDeleteMemory, handleUpdateMemory, handleResetChatMode, handleExecuteMemoryActions, 
    handleDetectGpsLocation,
    freeSlotsToday, creativePlacements, resolvedHabits, liveBlocks, handleTriggerShakeUndo, focusController,
    handleToggleBiweeklyPcCleanup, handleToggleAdhanOverrideSilent, 
    handleApplyTravel, handleDisableTravel, handleCompletePeriodicRitual, handlePostponePeriodicRitual,
    handleToggleCreativeToday, handleToggleComplete, handleDeleteBlock, handleRestoreBlock, 
    handleRestoreAllDeleted, handleSweepOldTombstones, 
    prayersReady,
  } = sa;
  const {
    queuedGoogleOpsCount, isFlushingGoogleOps, pendingQueueError, handleSyncPendingGoogleOps, failedGoogleOps, dismissFailedGoogleOp, retryFailedGoogleOp,
    handleExecuteCalendarActions, handleExecuteTaskActions, 
    handleUndoWorkspaceDelete, handleLogWaterCup, handleToggleWaterSlot, 
    handleToggleMedication, handleToggleMedicationDate, handleRefillMedication, 
    handleAddMedication, handleDeleteMedication, handleExecuteMedicationActions, 
    handleApplyAppSettings, currentSettingsSnapshot, handleApplySettingsPatch, hydrationToday,
  } = ha;

  const { handleCheckAppUpdates, handleGoogleSignIn, handleGoogleSignOut } = useUpdatesAndSignOut({
    activeTimeZone,
    hasHydratedRemoteRef: b.hasHydratedRemoteRef,
    hasHydratedCloudChatRef: sw.hasHydratedCloudChatRef,
    syncedChatTextByIdRef: sw.syncedChatTextByIdRef,
    cloudChatIdsRef: sw.cloudChatIdsRef,
    lastGmailAutoScanMsRef: sw.lastGmailAutoScanMsRef,
    gpsFirstAttemptedRef: sa.gpsFirstAttemptedRef,
    gmailRetryAttemptRef: sw.gmailRetryAttemptRef,
    setIsCheckingUpdates: b.setIsCheckingUpdates,
    setAvailableUpdate: b.setAvailableUpdate,
    setIsLoggingIn: b.setIsLoggingIn,
    setAuthUser: b.setAuthUser,
    setNeedsAuth: b.setNeedsAuth,
    setUseOfflineDemo: b.setUseOfflineDemo,
    setLocationResolutionState: b.setLocationResolutionState,
    setGoogleLinkState: b.setGoogleLinkState,
    setGoogleLastSyncedIso: b.setGoogleLastSyncedIso,
    setCalendarList: b.setCalendarList,
    setCalendarEvents: b.setCalendarEvents,
    setGmailDigest: b.setGmailDigest,
    setGmailScannedCount: b.setGmailScannedCount,
    setGmailLastSyncedIso: sw.setGmailLastSyncedIso,
    setGmailError: b.setGmailError,
    setGmailNeedsReauth: b.setGmailNeedsReauth,
    setMedications: b.setMedications,
    setCreativeActivities: b.setCreativeActivities,
    setHabits: b.setHabits,
    setMemories: b.setMemories,
    setLifeProfile: b.setLifeProfile,
    setDeviceSettings: b.setDeviceSettings,
    setChatMessages: b.setChatMessages,
    setSilentNotifications: b.setSilentNotifications,
    setPeriodicRituals: b.setPeriodicRituals,
    setChangelog: b.setChangelog,
    setPhoneBattery: b.setPhoneBattery,
    setPersistentAlert: b.setPersistentAlert,
    setStreaks: b.setStreaks,
    setHydrationHistory: b.setHydrationHistory,
    refreshWorkspace,
    clearGmailRetryTimers: sw.clearGmailRetryTimers,
    showToast: b.showToast,
  });

  const {
    handleTriggerRing, handleSimulateCharge90, handleSimulatePowerDisconnect,
    handleSimulateBedtimeLowBattery, handleToggleBypassCharging, handleSimulateWindowsWake,
    handleStopSmartChargeAlert, handleToggleSmartChargeKeepUntilUnplugged,
    handleToggleSmartChargeAlertEnabled, handleTestSmartChargeAlert,
  } = useBatteryGuardHandlers({
    activeTimeZone,
    firebaseUser: b.firebaseUser,
    batteryGuard,
    smartChargeAudioActive,
    appSettingsRef: b.appSettingsRef,
    phoneChargeLimitRef: b.phoneChargeLimitRef,
    setAlarmRinging: b.setAlarmRinging,
    setBatteryGuard: b.setBatteryGuard,
    setSmartChargeAudioActive: b.setSmartChargeAudioActive,
    setPhoneChargeAlertDismissed,
    setPersistentAlert,
    setPhoneBattery: b.setPhoneBattery,
    updateAppSettings: b.updateAppSettings,
    triggerTaskAlert,
    emitCrossDeviceSync: sw.emitCrossDeviceSync,
    appendChangelog: b.appendChangelog,
    showToast: b.showToast,
  });
  const {
    handleAddCreativeActivity, handleDeleteCreativeActivity, handleScheduleCreativeInCalendar, 
    handleExecuteCreativeActions, handleAddHabit, handleUpdateHabit, handleToggleHabitToday, 
    handleDeleteHabit, handleToggleHabitStatus, handleToggleHabitLockMerge, handleExecuteHabitActions, isStartingPermanentLink, 
    permanentLinkHintDismissed, setPermanentLinkHintDismissed, handleStartPermanentLink, 
    handleToggleWaterReminders, handleRequestNotificationPermission, 
    handleDismissTwoWay, handleToggleDailyCommitmentStreak, nextMedicationQuick, hasDailyWirdHabit, 
    capsuleTimerState, assistantContextSummary, handleExportBackupJson, handleImportBackupJson,
  } = dc;

  useWidgetBridgeEffect({
    sunMode, todayIso: todayCairoIso, timeZone: activeTimeZone, prayers, dailyRhythmPlan,
    dayTasks, habits, resolvedHabits, liveBlocks, capsuleTimerState, handleToggleHabitToday,
    nowTickMin: b.nowTickMin, hydrationToday, hydrationLoaded: hydrationHistory.length > 0,
    medications, lifeProfile, travelState, nextMedicationQuick,
    handleLogWaterCup, handleToggleMedication, onToggleQuiet: handleToggleQuiet, showToast,
  });

  useEffect(() => onWidgetDeepLinkNav(() => handleSelectTab('dashboard')), [handleSelectTab]);
  const handleSetVibrateFamilies = useVibrateFamilies(b.updateLifeProfileLocal);

  return {
    surfaceTheme, themeWaveDirection, activeTab, handleSelectTab, 
    language, setLanguage, activeBrandLogo, handleCheckAppUpdates, isCheckingUpdates,
    availableUpdate, setAvailableUpdate, sunMode, handleToggleSunMode, toastMessage, toastTone, showToast,
    authUser, needsAuth, googleLinkState, googleLastSyncedIso, workspaceTokenExpired, permanentLinkActive, permanentLinkHintDismissed,
    isStartingPermanentLink, handleStartPermanentLink, handleRefreshWorkspaceToken,
    setPermanentLinkHintDismissed, queuedGoogleOpsCount, isFlushingGoogleOps, pendingQueueError, handleSyncPendingGoogleOps, failedGoogleOps, dismissFailedGoogleOp, retryFailedGoogleOp,
    activeLocation, activeTimeZone, capsulePrefs, capsuleTimerState, googleDriveSynced, syncPulseSeq,
    handleAcknowledgeAudioAlert, handleAddMemory, handleApplyTravel, 
    handleDeleteMemory, handleDetectGpsLocation, handleDisableTravel, handleExecuteTaskActions,
    handleExportBackupJson, handleGoogleSignOut, handleImportBackupJson, handleLogWaterCup,
    handleResetBrandLogo, handleSelectBrandLogo, handleSetQuietMode, handleSnoozeAlert,
    handleStopSmartChargeAlert, handleTestSmartChargeAlert, handleToggleBiweeklyPcCleanup,
    handleToggleIncludePrayerAnchors, handleToggleMedication,
    handleToggleSmartChargeAlertEnabled, handleToggleSmartChargeKeepUntilUnplugged,
    handleUpdateCapsulePrefs, handleUpdateLifeProfile, handleUpdateMemory,
    handleUpdatePhoneChargeLimit, handleUpdateSoundRepeat, handleUpdateSunlightSettings,
    includeBiweeklyPcCleanup, includePrayerAnchors, isDetectingGps,
    isLifeProfileModalOpen, isLogoPickerOpen, isPomodoroModalOpen,
    isSyncingGoogleDrive, isTravelModalOpen, lifeProfile, liveBlocks, medications,
    memories, nextMedicationQuick, persistentAlert, phoneBattery, phoneChargeLimitPct,
    pomodoro, focusController, prayers, pushFullCloudBackupImmediately, pushToTasksVaultImmediately,
    quietMode, selectedLogoId, setIsLifeProfileModalOpen, setIsLogoPickerOpen,
    setIsPomodoroModalOpen, setIsTravelModalOpen, setPersistentAlert, setPomodoro,
    smartChargeAlertEnabled, smartChargeAudioActive, smartChargeKeepUntilUnplugged,
    sunlightSettings, todayCairoIso, travelState, triggerTaskAlert, dayTasks,
    adhanOverrideSilent, handleToggleAdhanOverrideSilent, 
    handleToggleSurfaceTheme, useOfflineDemo, setUseOfflineDemo,
    handleToggleComplete, handleDeleteBlock, handleRestoreBlock, handleRestoreAllDeleted, lastDeletedBlock,
    shakeUndoSecondsLeft, handleTriggerShakeUndo, tombstones, handleSweepOldTombstones, hydrationToday,
    hydrationHistory, handleToggleWaterSlot, handleToggleMedicationDate, handleRefillMedication,
    handleAddMedication, handleDeleteMedication, streaks,
    handleToggleDailyCommitmentStreak, prayersReady, locationResolutionState, isLoggingIn,
    loadingEvents, calendarList, calendarEvents,
    chatMessages, setChatMessages, handleGoogleSignIn, refreshWorkspace, handleExecuteCalendarActions,
    syncTier, setSyncTier, periodicRituals, handleCompletePeriodicRitual, handlePostponePeriodicRitual,
    batteryGuard, phoneChargeAlertDismissed, setPhoneChargeAlertDismissed, firestoreSynced,
    dailyRhythmPlan, fastingOverride, handleChangeFastingOverride,
    handleQuickUpdateWeight, activeSanctuary, handleCancelActiveSanctuaryEarly, silentNotifications,
    handleClearSilentNotifications, activeAudioAlert, weatherInfo, gmailDigest, gmailScannedCount,
    loadingGmail, gmailNeedsReauth, gmailError, gmailLastSyncedIso,
    fetchGmailDigest, handleLogSleepQuality, handleOpenAssistantWithPrompt, todayCalendarMeta,
    creativePlacements, freeSlotsToday, handleAddCreativeActivity, handleToggleCreativeToday,
    handleDeleteCreativeActivity, handleScheduleCreativeInCalendar, waterRemindersEnabled,
    notificationPermission, handleToggleWaterReminders, handleRequestNotificationPermission,
    tomorrowAlert, lowEnergyActive, handleToggleLowEnergyToday, hasDailyWirdHabit,
    lastDeletedWorkspaceItem, handleUndoWorkspaceDelete, setLastDeletedWorkspaceItem, wsConnected,
    activeOneTimeSilenceMinutes, sunlightSessions, 
    habits, resolvedHabits, handleAddHabit, handleUpdateHabit, handleToggleHabitToday,
    handleDeleteHabit, handleToggleHabitStatus, handleToggleHabitLockMerge, handleToggleBypassCharging, handleDismissTwoWay,
    handleTriggerRing, handleSimulateCharge90, handleSimulatePowerDisconnect, handleSimulateBedtimeLowBattery,
    deviceSettings, handleUpdateDeviceSettings, stealthAudioOnly, setStealthAudioOnly,
    handleSimulateWindowsWake, hasOpenedAssistantRef, assistantContextSummary,
    handleResetChatMode, handleExecuteMedicationActions, handleExecuteCreativeActions,
    handleExecuteHabitActions, handleApplyAppSettings, handleApplySettingsPatch,
    currentSettingsSnapshot, handleExecuteMemoryActions, pendingAssistantPrompt,
    setPendingAssistantPrompt, handleSaveCloudApiUrl, quietRemainingSec,
    alarmRinging: b.alarmRinging, hydrationHistoryRef: b.hydrationHistoryRef, isRefreshingWorkspaceToken: b.isRefreshingWorkspaceToken, nowTickMin: b.nowTickMin, handleSetVibrateFamilies,
    };
}

export type AppControllerModel = ReturnType<typeof useAppController>;
