import React, { Suspense, useEffect } from 'react';
import { PersistentAlertOverlay } from './PersistentAlertOverlay';
import { OfflineIndicator } from './OfflineIndicator';
import { DEFAULT_LOGO_ID } from './logoRegistry';
import { DEFAULT_SOUND_REPEATS } from '../engines/audioEngine';
import { setBackRootState } from '../services/nativeBridgeTypes';
import { isAndroidNativeApp, resolveNavPlatform } from '../services/platform';
import { isWindowsWebView } from '../app/alertMatch';
import { completeAlertItem, DAYTASK_COMPLETE_EVENT, HABIT_COMPLETE_EVENT } from '../app/completeAlertItem';
import { useNativeCardDone } from '../app/nativeCard';
import { useExitLinger } from '../hooks/useExitLinger';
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
    handleDeleteMemory,
    handleDetectGpsLocation,
    handleDisableTravel,
    handleExportBackupJson,
    handleGoogleSignIn,
    handleGoogleSignOut,
    handleImportBackupJson,
    handleLogWaterCup,
    handleResetBrandLogo,
    handleSelectBrandLogo,
    handleSelectTab,
    handleSnoozeAlert,
    handleStopSmartChargeAlert,
    handleToggleComplete,
    handleToggleIncludePrayerAnchors,
    handleToggleLanguage,
    handleToggleLowEnergyToday,
    lowEnergyActive,
    fastingDay,
    adhanOverrideSilent,
    handleToggleAdhanOverrideSilent,
    handleToggleMedication,
    handleUpdateCapsulePrefs,
    handleUpdateLifeProfile,
    handleUpdateMemory,
    handleUpdateSoundRepeat,
    handleUpdateSunlightSettings,
    includePrayerAnchors,
    waterReminders,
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

  // Stays mounted through its exit, then unmounts and drops the draft.
  const settingsMounted = useExitLinger(isLifeProfileModalOpen);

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
          if (opts && !opts.done && item?.medicationId && !item.isTest) {
            window.dispatchEvent(new CustomEvent('dayrhythm:alert-dismissed', {
              detail: { alertId: item.id, occurrenceKey: item.occurrenceKey },
            }));
            return;
          }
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

      {settingsMounted && (
        <Suspense fallback={null}>
          <LifeProfileModal
            isOpen={isLifeProfileModalOpen}
            onClose={() => setIsLifeProfileModalOpen(false)}
            profile={lifeProfile}
            prayers={prayers}
            language={language}
            onToggleLanguage={handleToggleLanguage}
            lowEnergyActive={lowEnergyActive}
            fastingDay={fastingDay}
            onToggleLowEnergyToday={handleToggleLowEnergyToday}
            travelActive={travelState.active}
            onOpenTravel={() => setIsTravelModalOpen(true)}
            onOpenDeviceTab={() => handleSelectTab(resolveNavPlatform() === 'mobile' ? 'mobile' : 'overlay')}
            memories={memories}
            onAddMemory={handleAddMemory}
            onUpdateMemory={handleUpdateMemory}
            onDeleteMemory={handleDeleteMemory}
            onSaveProfile={handleUpdateLifeProfile}
            onDetectGpsLocation={handleDetectGpsLocation}
            isDetectingGps={isDetectingGps}
            includePrayerAnchors={includePrayerAnchors}
            onToggleIncludePrayerAnchors={handleToggleIncludePrayerAnchors}
            waterReminders={waterReminders}
            adhanOverrideSilent={adhanOverrideSilent}
            onToggleAdhanOverrideSilent={handleToggleAdhanOverrideSilent}
            calendarConnected={!needsAuth}
            onGoogleSignIn={handleGoogleSignIn}
            onGoogleSignOut={handleGoogleSignOut}
            soundRepeats={lifeProfile.soundRepeats ?? DEFAULT_SOUND_REPEATS}
            onUpdateSoundRepeat={handleUpdateSoundRepeat}
            onTriggerTaskAlert={triggerTaskAlert}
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
            availableUpdate={props.availableUpdate}
            onDismissUpdate={props.onDismissUpdate}
          />
        </Suspense>
      )}

      <SecondaryModals p={props} />
    </>
  );
}
