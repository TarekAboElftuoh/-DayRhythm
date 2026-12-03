import React, { Suspense } from 'react';
import { PersistentAlertOverlay } from './PersistentAlertOverlay';
import { OfflineIndicator } from './OfflineIndicator';
import { DEFAULT_LOGO_ID } from './logoRegistry';
import { DEFAULT_SOUND_REPEATS } from '../engines/audioEngine';
import { isAndroidNativeApp } from '../services/platform';
import { isWindowsWebView } from '../app/alertMatch';
import { completeAlertItem, DAYTASK_COMPLETE_EVENT, HABIT_COMPLETE_EVENT } from '../app/completeAlertItem';
import { useNativeCardDone } from '../app/nativeCard';
import { FloatingPiPCapsule, LifeProfileModal, type AppModalsProps } from './modals/types';
import { SecondaryModals } from './modals/SecondaryModals';
export type { AppModalsProps };

export function AppModals(props: AppModalsProps) {
  const {
    activeBrandLogo,
    activeLocation,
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
    handleExecuteTaskActions,
    handleExportBackupJson,
    handleGoogleSignOut,
    handleImportBackupJson,
    handleLogWaterCup,
    handleResetBrandLogo,
    handleSelectBrandLogo,
    handleSelectTab,
    handleSetQuietMode,
    handleSnoozeAlert,
    handleStopSmartChargeAlert,
    handleTestSmartChargeAlert,
    handleToggleComplete,
    handleToggleBiweeklyPcCleanup,
    handleToggleFridayMode,
    handleToggleIncludePrayerAnchors,
    adhanOverrideSilent,
    handleToggleAdhanOverrideSilent,
    handleToggleMedication,
    handleToggleSmartChargeAlertEnabled,
    handleToggleSmartChargeKeepUntilUnplugged,
    handleUpdateCapsulePrefs,
    handleUpdateLifeProfile,
    handleUpdateMemory,
    handleUpdatePhoneChargeLimit,
    handleUpdateSoundRepeat,
    handleUpdateSunlightSettings,
    includeBiweeklyPcCleanup,
    includePrayerAnchors,
    isDetectingGps,
    isFridayMode,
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
    phoneChargeLimitPct,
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
    smartChargeAlertEnabled,
    smartChargeAudioActive,
    smartChargeKeepUntilUnplugged,
    sunlightSettings,
    todayCairoIso,
    travelState,
    triggerTaskAlert,
  } = props;

  const completeDeps = {
    logWater: () => handleLogWaterCup(),
    confirmMedication: (medId: string, doseTime24?: string, dateIso?: string) =>
      handleToggleMedication(medId, doseTime24, { ensureTaken: true, dateIso }),
    completeHabit: (habitId: string) =>
      window.dispatchEvent(new CustomEvent(HABIT_COMPLETE_EVENT, { detail: { habitId } })),
    completeDayTask: (dayTaskId: string) =>
      window.dispatchEvent(new CustomEvent(DAYTASK_COMPLETE_EVENT, { detail: { dayTaskId } })),
    completeGoogleTask: (taskId: string, taskListId: string, title: string) => {
      void handleExecuteTaskActions([{ operation: 'complete', title, taskId, taskListId }]).catch(() => {});
    },
    completeBlock: (blockId: string) => handleToggleComplete(blockId, true),
  };
  useNativeCardDone({ persistentAlert, completeDeps, handleAcknowledgeAudioAlert, handleStopSmartChargeAlert });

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
            activeLocation={activeLocation}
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
            isFridayMode={isFridayMode}
            onToggleFridayMode={handleToggleFridayMode}
            includeBiweeklyPcCleanup={includeBiweeklyPcCleanup}
            onToggleBiweeklyPcCleanup={handleToggleBiweeklyPcCleanup}
            calendarConnected={!needsAuth}
            onGoogleSignOut={handleGoogleSignOut}
            quietMode={quietMode}
            onSetQuietMode={handleSetQuietMode}
            soundRepeats={lifeProfile.soundRepeats ?? DEFAULT_SOUND_REPEATS}
            onUpdateSoundRepeat={handleUpdateSoundRepeat}
            onTriggerTaskAlert={triggerTaskAlert}
            phoneBattery={phoneBattery}
            phoneChargeLimitPct={phoneChargeLimitPct}
            onUpdatePhoneChargeLimit={handleUpdatePhoneChargeLimit}
            smartChargeAlertEnabled={smartChargeAlertEnabled}
            onToggleSmartChargeAlertEnabled={handleToggleSmartChargeAlertEnabled}
            smartChargeKeepUntilUnplugged={smartChargeKeepUntilUnplugged}
            onToggleSmartChargeKeepUntilUnplugged={handleToggleSmartChargeKeepUntilUnplugged}
            smartChargeAudioActive={smartChargeAudioActive}
            onTestSmartChargeAlert={handleTestSmartChargeAlert}
            onCheckAppUpdates={handleCheckAppUpdates}
            activeBrandLogo={{
              titleAr: activeBrandLogo.titleAr,
              src: activeBrandLogo.src,
              isDefault: activeBrandLogo.id === DEFAULT_LOGO_ID,
            }}
            onOpenLogoPicker={() => setIsLogoPickerOpen(true)}
            capsulePrefs={capsulePrefs}
            onChangeCapsulePrefs={handleUpdateCapsulePrefs}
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
