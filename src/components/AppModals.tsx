import React, { Suspense, useEffect } from 'react';
import { PersistentAlertOverlay } from './PersistentAlertOverlay';
import { OfflineIndicator } from './OfflineIndicator';
import { DEFAULT_LOGO_ID } from './logoRegistry';
import { DEFAULT_SOUND_REPEATS } from '../engines/audioEngine';
import { setBackRootState } from '../services/nativeBridgeTypes';
import { isAndroidNativeApp } from '../services/platform';
import { isWindowsWebView } from '../app/alertMatch';
import { completeAlertItem, DAYTASK_COMPLETE_EVENT, HABIT_COMPLETE_EVENT } from '../app/completeAlertItem';
import { useNativeCardDone } from '../app/nativeCard';
import { getPomodoroTickRemaining } from '../app/pomodoroTickStore';
import { liveFocusSessionSnapshot } from '../engines/focus/focusNativeActions';
import { FloatingPiPCapsule, LifeProfileModal, type AppModalsProps } from './modals/types';
import { SecondaryModals } from './modals/SecondaryModals';
export type { AppModalsProps };

export function AppModals(props: AppModalsProps) {
  const {
    activeBrandLogo,
    activeTimeZone,
    capsulePrefs,
    capsuleTimerState,
    googleDriveSynced,
    handleAcknowledgeAudioAlert,
    handleAddMemory,
    handleApplyTravel,
    handleCheckAppUpdates,
    handleDeleteMemory,
    handleDetectGpsLocation,
    handleDisableTravel,
    handleExportBackupJson,
    handleGoogleSignOut,
    handleImportBackupJson,
    handleLogWaterCup,
    handleResetBrandLogo,
    handleSelectBrandLogo,
    handleSelectTab,
    handleSnoozeAlert,
    handleStopSmartChargeAlert,
    handleToggleComplete,
    handleToggleBiweeklyPcCleanup,
    handleToggleIncludePrayerAnchors,
    handleToggleLanguage,
    handleToggleLowEnergyToday,
    lowEnergyActive,
    availableUpdate,
    isCheckingUpdates,
    adhanOverrideSilent,
    handleToggleAdhanOverrideSilent,
    handleToggleMedication,
    handleUpdateCapsulePrefs,
    handleUpdateLifeProfile,
    handleUpdateMemory,
    handleUpdateSoundRepeat,
    handleUpdateSunlightSettings,
    includeBiweeklyPcCleanup,
    includePrayerAnchors,
    isDetectingGps,
    isLifeProfileModalOpen,
    isLogoPickerOpen,
    isPomodoroModalOpen,
    isSyncingGoogleDrive,
    isTravelModalOpen,
    language,
    lifeProfile,
    liveBlocks,
    medications,
    memories,
    needsAuth,
    nextMedicationQuick,
    persistentAlert,
    phoneBattery,
    pomodoro,
    prayers,
    pushFullCloudBackupImmediately,
    pushToTasksVaultImmediately,
    quietMode,
    selectedLogoId,
    setIsLifeProfileModalOpen,
    setIsLogoPickerOpen,
    setIsPomodoroModalOpen,
    setIsTravelModalOpen,
    setPersistentAlert,
    setPomodoro,
    sunlightSettings,
    todayCairoIso,
    travelState,
    triggerTaskAlert,
  } = props;

  const completeDeps = {
    logWater: (occurrenceKey?: string) => handleLogWaterCup({ alertKey: occurrenceKey }),
    confirmMedication: (medId: string, doseTime24?: string, dateIso?: string) =>
      handleToggleMedication(medId, doseTime24, { ensureTaken: true, dateIso }),
    completeHabit: (habitId: string) =>
      window.dispatchEvent(new CustomEvent(HABIT_COMPLETE_EVENT, { detail: { habitId } })),
    completeDayTask: (dayTaskId: string) =>
      window.dispatchEvent(new CustomEvent(DAYTASK_COMPLETE_EVENT, { detail: { dayTaskId } })),
    completeBlock: (blockId: string) => handleToggleComplete(blockId, true),
  };
  useNativeCardDone({ persistentAlert, completeDeps, handleAcknowledgeAudioAlert, handleStopSmartChargeAlert });

  const atRoot =
    !isLifeProfileModalOpen &&
    !isTravelModalOpen &&
    !isPomodoroModalOpen &&
    !isLogoPickerOpen &&
    (!persistentAlert || isWindowsWebView());
  useEffect(() => {
    setBackRootState(atRoot);
  }, [atRoot]);

  return (
    <>
      {!isAndroidNativeApp() && (
        <Suspense fallback={null}>
          <FloatingPiPCapsule
            nextEmoji={capsuleTimerState.emoji}
            nextTitle={capsuleTimerState.title}
            statusLabel={capsuleTimerState.statusLabel}
            sourceKind={capsuleTimerState.sourceKind}
            countdownText={capsuleTimerState.countdownText}
            isNow={capsuleTimerState.isNow}
            isUrgent={capsuleTimerState.isUrgent}
            progressRatio={capsuleTimerState.progressRatio}
            targetEpochMs={capsuleTimerState.targetEpochMs}
            durationSeconds={capsuleTimerState.durationSeconds}
            calendarTrack={capsuleTimerState.calendarTrack}
            taskTrack={capsuleTimerState.taskTrack}
            upcomingQueue={capsuleTimerState.upcomingQueue}
            focusSession={liveFocusSessionSnapshot(pomodoro, pomodoro.isRunning ? getPomodoroTickRemaining(pomodoro.remainingSeconds) : pomodoro.remainingSeconds)}
            phoneBattery={phoneBattery}
            capsulePrefs={capsulePrefs}
            onChangeCapsulePrefs={handleUpdateCapsulePrefs}
            onQuickLogWater={handleLogWaterCup}
            nextMedicationQuick={nextMedicationQuick}
            onQuickTakeMedication={handleToggleMedication}
            onOpenDashboard={() => handleSelectTab('dashboard')}
          />
        </Suspense>
      )}

      <PersistentAlertOverlay
        alert={isWindowsWebView() ? null : persistentAlert}
        defaultSnoozeMinutes={lifeProfile.defaultSnoozeMinutes ?? 5}
        allowVibration={quietMode !== 'silent_all'}
        onDismiss={(opts) => {
          if (persistentAlert?.id.startsWith('charge_')) {
            handleStopSmartChargeAlert();
            return;
          }
          const item = persistentAlert;
          handleAcknowledgeAudioAlert({
            occurrenceKey: opts?.occurrenceKey,
            completeLocal: opts?.done && item ? () => completeAlertItem(item, completeDeps) : undefined,
          });
        }}
        onAutoSnooze={(alertItem, mins) => {
          handleSnoozeAlert(alertItem, mins, { localOnly: true });
        }}
        onSnoozeAlert={handleSnoozeAlert}
      />

      <OfflineIndicator language={language} />

      {isLifeProfileModalOpen && (
        <Suspense fallback={null}>
          <LifeProfileModal
            isOpen={isLifeProfileModalOpen}
            onClose={() => setIsLifeProfileModalOpen(false)}
            profile={lifeProfile}
            prayers={prayers}
            language={language}
            onToggleLanguage={handleToggleLanguage}
            lowEnergyActive={lowEnergyActive}
            onToggleLowEnergyToday={handleToggleLowEnergyToday}
            travelActive={travelState.active}
            onOpenTravel={() => setIsTravelModalOpen(true)}
            onOpenPhoneTab={() => handleSelectTab('mobile')}
            memories={memories}
            onAddMemory={handleAddMemory}
            onUpdateMemory={handleUpdateMemory}
            onDeleteMemory={handleDeleteMemory}
            onSaveProfile={handleUpdateLifeProfile}
            onDetectGpsLocation={handleDetectGpsLocation}
            isDetectingGps={isDetectingGps}
            includePrayerAnchors={includePrayerAnchors}
            onToggleIncludePrayerAnchors={handleToggleIncludePrayerAnchors}
            adhanOverrideSilent={adhanOverrideSilent}
            onToggleAdhanOverrideSilent={handleToggleAdhanOverrideSilent}
            includeBiweeklyPcCleanup={includeBiweeklyPcCleanup}
            onToggleBiweeklyPcCleanup={handleToggleBiweeklyPcCleanup}
            calendarConnected={!needsAuth}
            onGoogleSignOut={handleGoogleSignOut}
            soundRepeats={lifeProfile.soundRepeats ?? DEFAULT_SOUND_REPEATS}
            onUpdateSoundRepeat={handleUpdateSoundRepeat}
            onTriggerTaskAlert={triggerTaskAlert}
            onCheckAppUpdates={handleCheckAppUpdates}
            isCheckingUpdates={isCheckingUpdates}
            availableUpdate={availableUpdate}
            activeBrandLogo={{
              titleAr: activeBrandLogo.titleAr,
              src: activeBrandLogo.src,
              isDefault: activeBrandLogo.id === DEFAULT_LOGO_ID,
            }}
            onOpenLogoPicker={() => setIsLogoPickerOpen(true)}
            googleDriveSynced={googleDriveSynced}
            onSyncGoogleDriveNow={pushFullCloudBackupImmediately}
            isSyncingGoogleDrive={isSyncingGoogleDrive}
            onExportBackupJson={handleExportBackupJson}
            onImportBackupJson={handleImportBackupJson}
            sunlightSettings={sunlightSettings}
            onUpdateSunlightSettings={handleUpdateSunlightSettings}
          />
        </Suspense>
      )}

      <SecondaryModals p={props} />
    </>
  );
}
