import React, { useEffect, useRef } from 'react';
import '../styles/sky.css';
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
import { useMobileKeyboardOpen } from '../hooks/useMobileKeyboardOpen';
import type { AppControllerModel } from './useAppController';

const DashboardPullIndicator: React.FC<{ active: boolean; onRefresh: () => Promise<unknown> }> = ({ active, onRefresh }) => {
  const { pullPx, refreshing } = usePullToRefresh(active, onRefresh);
  return <PullIndicator pullPx={pullPx} refreshing={refreshing} />;
};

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
    sunlightSettings, todayCairoIso, travelState, triggerTaskAlert, handleToggleLowEnergyToday, lowEnergyActive, dailyRhythmPlan, handleChangeFastingOverride,
  } = a;
  const handleToggleLanguage = () => setLanguage((l: 'ar' | 'en') => (l === 'ar' ? 'en' : 'ar'));
  const borderless = supportsBorderlessWindow();
  const keyboardOpen = useMobileKeyboardOpen();
  // Chrome may shrink only the visual viewport. Android adjustResize already shrinks the layout.
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!keyboardOpen || !viewport) return;
    const root = document.documentElement;
    const sync = () => {
      const covered = Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop);
      root.style.setProperty('--dr-ime-bottom', `${covered}px`);
      root.style.setProperty('--dr-ime-top', `${viewport.offsetTop}px`);
    };
    sync();
    viewport.addEventListener('resize', sync);
    viewport.addEventListener('scroll', sync);
    return () => {
      viewport.removeEventListener('resize', sync);
      viewport.removeEventListener('scroll', sync);
      root.style.removeProperty('--dr-ime-bottom');
      root.style.removeProperty('--dr-ime-top');
    };
  }, [keyboardOpen]);

  const mainPadClass = activeTab === 'assistant' ? 'md:pb-8' : keyboardOpen
    ? 'pb-[calc(16px+var(--dr-ime-bottom,0px))]'
    : 'pb-[calc(72px+max(8px,env(safe-area-inset-bottom))+var(--dr-alert-space,0px))] md:pb-[calc(32px+var(--dr-alert-h,0px))]';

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
          ? 'app-root h-[100dvh] flex flex-col overflow-hidden sun:bg-[var(--bg-canvas)] text-zinc-100'
          : 'app-root min-h-[100dvh] overflow-x-clip sun:bg-[var(--bg-canvas)] text-zinc-100'
      }
    >
      <div aria-hidden="true" className="dr-sky">
        <i className="dr-sky__stars dr-sky__stars--far" />
        <i className="dr-sky__stars dr-sky__stars--near" />
        <i className="dr-sky__stars dr-sky__stars--bright" />
        <b className="dr-sky__veil" />
      </div>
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
        isMobileKeyboardOpen={keyboardOpen}
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        language={language}
        quietMode={quietMode}
        onSetQuietMode={handleSetQuietMode}
        onOpenSettings={() => setIsLifeProfileModalOpen(true)}
        brandLogoSrc={activeBrandLogo?.src ?? null}
        availableUpdate={availableUpdate}
        sunMode={sunMode}
        onToggleSunMode={handleToggleSunMode}
        syncPulseSeq={syncPulseSeq}
      />

      <DashboardPullIndicator active={activeTab === 'dashboard'} onRefresh={() => a.refreshWorkspace()} />

      <Toast message={toastMessage} tone={toastTone} onDismiss={() => showToast('')} />
      <SpecialFastPrompt todayCairoIso={todayCairoIso} activeTimeZone={activeTimeZone} />

      <main className={borderless ? `flex-1 min-h-0 overflow-y-auto overflow-x-clip ${mainPadClass}` : mainPadClass} onScroll={borderless ? onMainScroll : undefined}>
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
        handleGoogleSignIn={needsAuth ? a.handleGoogleSignIn : a.handleRefreshWorkspaceToken}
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
        fastingDay={{
          todayIso: todayCairoIso,
          isFastingToday: Boolean(dailyRhythmPlan.isFastingToday),
          autoFastToday: Boolean(dailyRhythmPlan.autoFastToday),
          fastingReasonAr: dailyRhythmPlan.fastingReasonAr,
          onChange: handleChangeFastingOverride,
          showToast,
        }}
        availableUpdate={availableUpdate}
        onDismissUpdate={() => setAvailableUpdate(null)}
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
