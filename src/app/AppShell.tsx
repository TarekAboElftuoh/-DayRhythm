import React, { useEffect, useRef } from 'react';
import { TopBar } from '../components/TopBar';
import { supportsBorderlessWindow } from '../components/WindowControls';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { Toast } from '../components/ui/Toast';
import { SpecialFastPrompt } from '../components/SpecialFastPrompt';
import { AppModals } from '../components/AppModals';
import { AppMainTabs } from './AppMainTabs';
import { AppShellBanners } from './AppShellBanners';
import { PullIndicator } from '../components/PullIndicator';
import { usePullToRefresh } from '../hooks/usePullToRefresh';
import type { AppControllerModel } from './useAppController';

export const AppShell: React.FC<{ a: AppControllerModel }> = ({ a }) => {
  const {
    themeWaveDirection, activeTab, handleSelectTab, 
    language, setLanguage, activeBrandLogo, handleCheckAppUpdates, isCheckingUpdates,
    availableUpdate, setAvailableUpdate, sunMode, handleToggleSunMode, toastMessage, toastTone, showToast,
    needsAuth,
    activeLocation, activeTimeZone, capsulePrefs, capsuleTimerState, googleDriveSynced, syncPulseSeq,
    handleAcknowledgeAudioAlert, handleAddMemory, handleApplyTravel, 
    handleDeleteMemory, handleDetectGpsLocation, handleDisableTravel,
    handleExportBackupJson, handleGoogleSignOut, handleImportBackupJson, handleLogWaterCup,
    handleResetBrandLogo, handleSelectBrandLogo, handleSetQuietMode, handleSnoozeAlert,
    handleStopSmartChargeAlert, handleToggleBiweeklyPcCleanup, handleToggleComplete,
    handleToggleIncludePrayerAnchors, adhanOverrideSilent, handleToggleAdhanOverrideSilent, handleToggleMedication,

    handleUpdateCapsulePrefs, handleUpdateLifeProfile, handleUpdateMemory,
    handleUpdateSoundRepeat, handleUpdateSunlightSettings,
    includeBiweeklyPcCleanup, includePrayerAnchors, isDetectingGps,
    waterRemindersEnabled, notificationPermission, handleToggleWaterReminders, handleRequestNotificationPermission,
    isLifeProfileModalOpen, isLogoPickerOpen, isPomodoroModalOpen,
    isSyncingGoogleDrive, isTravelModalOpen, lifeProfile, liveBlocks, medications, habits,
    memories, nextMedicationQuick, persistentAlert, phoneBattery,
    pomodoro, focusController, prayers, pushFullCloudBackupImmediately, pushToTasksVaultImmediately,
    quietMode, selectedLogoId, setIsLifeProfileModalOpen, setIsLogoPickerOpen,
    setIsPomodoroModalOpen, setIsTravelModalOpen, setPersistentAlert, setPomodoro,
    sunlightSettings, todayCairoIso, travelState, triggerTaskAlert, handleToggleLowEnergyToday, lowEnergyActive,
  } = a;
  const { pullPx, refreshing } = usePullToRefresh(a.activeTab === 'dashboard', () => a.refreshWorkspace());
  const handleToggleLanguage = () => setLanguage((l: 'ar' | 'en') => (l === 'ar' ? 'en' : 'ar'));
  const borderless = supportsBorderlessWindow();
  const mainPadClass = activeTab === 'assistant' ? 'md:pb-8' : 'pb-[calc(7rem+env(safe-area-inset-bottom))] md:pb-8';

  const scrollTimer = useRef<number>(0);
  useEffect(() => () => window.clearTimeout(scrollTimer.current), []);
  const onMainScroll = ({ currentTarget: el }: React.UIEvent<HTMLElement>) => {
    el.classList.add('is-scrolling');
    window.clearTimeout(scrollTimer.current);
    scrollTimer.current = window.setTimeout(() => el.classList.remove('is-scrolling'), 900);
  };

  useEffect(() => {
    document.documentElement.classList.toggle('win-borderless', borderless);
    return () => {
      document.documentElement.classList.remove('win-borderless');
    };
  }, [borderless]);

  return (
    <ErrorBoundary>
    <div
      className={
        borderless
          ? 'app-root h-[100dvh] flex flex-col overflow-hidden bg-[var(--bg-canvas)] text-zinc-100'
          : 'app-root min-h-[100dvh] overflow-x-clip bg-[var(--bg-canvas)] text-zinc-100'
      }
    >
      {themeWaveDirection && (
        <div
          aria-hidden="true"
          className={`theme-wave-overlay ${
            themeWaveDirection === 'sun'
              ? 'theme-wave-overlay--sun'
              : 'theme-wave-overlay--night'
          }`}
        />
      )}
      <TopBar
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        language={language}
        quietMode={quietMode}
        onSetQuietMode={handleSetQuietMode}
        onOpenSettings={() => setIsLifeProfileModalOpen(true)}
        brandLogoSrc={activeBrandLogo?.src ?? null}
        availableUpdate={availableUpdate}
        onDismissUpdate={() => setAvailableUpdate(null)}
        sunMode={sunMode}
        onToggleSunMode={handleToggleSunMode}
        syncPulseSeq={syncPulseSeq}
      />

      <PullIndicator pullPx={pullPx} refreshing={refreshing} />

      {toastMessage && <Toast message={toastMessage} tone={toastTone} onDismiss={() => showToast('')} />}
      <SpecialFastPrompt todayCairoIso={todayCairoIso} activeTimeZone={activeTimeZone} />

      <main className={borderless ? `flex-1 min-h-0 overflow-y-auto ${mainPadClass}` : mainPadClass} onScroll={borderless ? onMainScroll : undefined}>
        <AppShellBanners a={a} />

        <AppMainTabs a={a} />
      </main>

      <AppModals
        activeBrandLogo={activeBrandLogo}
        activeLocation={activeLocation}
        activeTimeZone={activeTimeZone}
        capsulePrefs={capsulePrefs}
        capsuleTimerState={capsuleTimerState}
        googleDriveSynced={googleDriveSynced}
        handleAcknowledgeAudioAlert={handleAcknowledgeAudioAlert}
        handleAddMemory={handleAddMemory}
        handleApplyTravel={handleApplyTravel}
        handleCheckAppUpdates={handleCheckAppUpdates}
        handleDeleteMemory={handleDeleteMemory}
        handleDetectGpsLocation={handleDetectGpsLocation}
        handleDisableTravel={handleDisableTravel}
        handleExportBackupJson={handleExportBackupJson}
        handleGoogleSignOut={handleGoogleSignOut}
        handleImportBackupJson={handleImportBackupJson}
        handleLogWaterCup={handleLogWaterCup}
        handleResetBrandLogo={handleResetBrandLogo}
        handleSelectBrandLogo={handleSelectBrandLogo}
        handleSelectTab={handleSelectTab}
        handleSnoozeAlert={handleSnoozeAlert}
        handleStopSmartChargeAlert={handleStopSmartChargeAlert}
        handleToggleComplete={handleToggleComplete}
        handleToggleBiweeklyPcCleanup={handleToggleBiweeklyPcCleanup}
        handleToggleIncludePrayerAnchors={handleToggleIncludePrayerAnchors}
        handleToggleLanguage={handleToggleLanguage}
        handleToggleLowEnergyToday={handleToggleLowEnergyToday}
        lowEnergyActive={lowEnergyActive}
        availableUpdate={availableUpdate}
        isCheckingUpdates={isCheckingUpdates}
        adhanOverrideSilent={adhanOverrideSilent}
        handleToggleAdhanOverrideSilent={handleToggleAdhanOverrideSilent}
        handleToggleMedication={handleToggleMedication}
        handleUpdateCapsulePrefs={handleUpdateCapsulePrefs}
        handleUpdateLifeProfile={handleUpdateLifeProfile}
        handleUpdateMemory={handleUpdateMemory}
        handleUpdateSoundRepeat={handleUpdateSoundRepeat}
        includeBiweeklyPcCleanup={includeBiweeklyPcCleanup}
        includePrayerAnchors={includePrayerAnchors}
        waterReminders={{
          enabled: waterRemindersEnabled, permission: notificationPermission,
          onToggle: handleToggleWaterReminders, onRequestPermission: handleRequestNotificationPermission,
        }}
        isDetectingGps={isDetectingGps}
        isLifeProfileModalOpen={isLifeProfileModalOpen}
        isLogoPickerOpen={isLogoPickerOpen}
        isPomodoroModalOpen={isPomodoroModalOpen}
        isSyncingGoogleDrive={isSyncingGoogleDrive}
        isTravelModalOpen={isTravelModalOpen}
        language={language}
        lifeProfile={lifeProfile}
        liveBlocks={liveBlocks}
        medications={medications}
        habits={habits}
        memories={memories}
        needsAuth={needsAuth}
        nextMedicationQuick={nextMedicationQuick}
        persistentAlert={persistentAlert}
        phoneBattery={phoneBattery}
        pomodoro={pomodoro}
        focusController={focusController}
        prayers={prayers}
        pushFullCloudBackupImmediately={pushFullCloudBackupImmediately}
        pushToTasksVaultImmediately={pushToTasksVaultImmediately}
        quietMode={quietMode}
        selectedLogoId={selectedLogoId}
        setIsLifeProfileModalOpen={setIsLifeProfileModalOpen}
        setIsLogoPickerOpen={setIsLogoPickerOpen}
        setIsPomodoroModalOpen={setIsPomodoroModalOpen}
        setIsTravelModalOpen={setIsTravelModalOpen}
        setPersistentAlert={setPersistentAlert}
        setPomodoro={setPomodoro}
        sunlightSettings={sunlightSettings}
        handleUpdateSunlightSettings={handleUpdateSunlightSettings}
        todayCairoIso={todayCairoIso}
        travelState={travelState}
        triggerTaskAlert={triggerTaskAlert}
      />
    </div>
    </ErrorBoundary>
  );
};
