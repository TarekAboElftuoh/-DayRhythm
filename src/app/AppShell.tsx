import React, { useEffect, useRef } from 'react';
import { TopBar } from '../components/TopBar';
import { supportsBorderlessWindow } from '../components/WindowControls';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { Toast } from '../components/ui/Toast';
import { SpecialFastPrompt } from '../components/SpecialFastPrompt';
import { AppModals } from '../components/AppModals';
import { isPermanentLinkAvailable } from '../services/googleOfflineAccess';
import { AppMainTabs } from './AppMainTabs';
import { PullIndicator } from '../components/PullIndicator';
import { usePullToRefresh } from '../hooks/usePullToRefresh';
import type { AppControllerModel } from './useAppController';

export const AppShell: React.FC<{ a: AppControllerModel }> = ({ a }) => {
  const {
    themeWaveDirection, activeTab, handleSelectTab, 
    language, setLanguage, activeBrandLogo, handleCheckAppUpdates, isCheckingUpdates,
    availableUpdate, setAvailableUpdate, sunMode, handleToggleSunMode, toastMessage, toastTone,
    authUser, needsAuth, googleLinkState, googleLastSyncedIso, gmailLastSyncedIso, permanentLinkActive, permanentLinkHintDismissed,
    isStartingPermanentLink, handleStartPermanentLink, handleRefreshWorkspaceToken,
    isRefreshingWorkspaceToken, setPermanentLinkHintDismissed, queuedGoogleOpsCount, failedGoogleOps, dismissFailedGoogleOp, retryFailedGoogleOp,
    activeLocation, activeTimeZone, capsulePrefs, capsuleTimerState, googleDriveSynced, syncPulseSeq,
    handleAcknowledgeAudioAlert, handleAddMemory, handleApplyTravel, 
    handleDeleteMemory, handleDetectGpsLocation, handleDisableTravel, handleExecuteTaskActions,
    handleExportBackupJson, handleGoogleSignOut, handleImportBackupJson, handleLogWaterCup,
    handleResetBrandLogo, handleSelectBrandLogo, handleSetQuietMode, handleSnoozeAlert,
    handleStopSmartChargeAlert, handleToggleBiweeklyPcCleanup, handleToggleComplete,
    handleToggleIncludePrayerAnchors, adhanOverrideSilent, handleToggleAdhanOverrideSilent, handleToggleMedication,

    handleUpdateCapsulePrefs, handleUpdateLifeProfile, handleUpdateMemory,
    handleUpdateSoundRepeat, handleUpdateSunlightSettings,
    includeBiweeklyPcCleanup, includePrayerAnchors, isDetectingGps,
    isLifeProfileModalOpen, isLogoPickerOpen, isPomodoroModalOpen,
    isSyncingGoogleDrive, isTravelModalOpen, lifeProfile, liveBlocks, medications, habits,
    memories, nextMedicationQuick, persistentAlert, phoneBattery,
    pomodoro, prayers, pushFullCloudBackupImmediately, pushToTasksVaultImmediately,
    quietMode, selectedLogoId, setIsLifeProfileModalOpen, setIsLogoPickerOpen,
    setIsPomodoroModalOpen, setIsTravelModalOpen, setPersistentAlert, setPomodoro,

    sunlightSettings, todayCairoIso, travelState, triggerTaskAlert, handleToggleLowEnergyToday, lowEnergyActive,
  } = a;
  const { pullPx, refreshing } = usePullToRefresh(a.activeTab === 'dashboard', () => a.refreshWorkspace());
  const handleToggleLanguage = () => setLanguage((l: 'ar' | 'en') => (l === 'ar' ? 'en' : 'ar'));
  const borderless = supportsBorderlessWindow();
  const lastSyncTimeLabel = (() => {
    const iso = googleLastSyncedIso || gmailLastSyncedIso;
    if (!iso) return '';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    try {
      return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: activeTimeZone }).format(d);
    } catch {
      return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    }
  })();
  const showOfflineBanner = Boolean(authUser && !needsAuth && googleLinkState === 'offline');
  const showRevokedBanner = Boolean(authUser && !needsAuth && googleLinkState === 'revoked');
  const showLinkHintBanner = Boolean(authUser && !needsAuth && googleLinkState === 'online' && !permanentLinkActive && isPermanentLinkAvailable() && !permanentLinkHintDismissed);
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

      {toastMessage && <Toast message={toastMessage} tone={toastTone} />}
      <SpecialFastPrompt todayCairoIso={todayCairoIso} activeTimeZone={activeTimeZone} />

      <main className={borderless ? `flex-1 min-h-0 overflow-y-auto ${mainPadClass}` : mainPadClass} onScroll={borderless ? onMainScroll : undefined}>
        {showOfflineBanner && (
          <div className="max-w-[1380px] mx-auto px-3 sm:px-6 pt-3">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2 text-xs text-zinc-300">
              {`بدون نت — بيانات آخر مزامنة ${lastSyncTimeLabel || '--:--'}`}
            </div>
          </div>
        )}

        {(showRevokedBanner || showLinkHintBanner) && (
          <div className="max-w-[1380px] mx-auto px-3 sm:px-6 pt-3">
            <div
              className={`rounded-xl border px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
                showRevokedBanner
                  ? 'border-amber-400/35 bg-amber-400/[0.06]'
                  : 'border-[#7FFFD4]/25 bg-[#7FFFD4]/[0.04]'
              }`}
            >
              <span className={showRevokedBanner ? 'text-amber-200 font-semibold' : 'text-zinc-300'}>
                {showRevokedBanner
                  ? 'ربط Google انتهى — التقويم والمهام مش بيتحدّثوا دلوقتي.'
                  : 'فعّل الربط الدائم مع Google علشان الربط ميقعش كل ساعة.'}
              </span>
              <div className="flex items-center gap-2">
                {isPermanentLinkAvailable() && !permanentLinkActive && (
                  <button
                    type="button"
                    onClick={() => void handleStartPermanentLink()}
                    disabled={isStartingPermanentLink}
                    className="min-h-[34px] px-3 rounded-xl bg-[var(--dr-aqua)] text-black font-bold hover:bg-[#7FFFD4]/90 disabled:opacity-60 cursor-pointer"
                  >
                    {isStartingPermanentLink ? 'جارٍ التحويل لـ Google…' : '🔗 ربط دائم'}
                  </button>
                )}
                {showRevokedBanner && (
                  <button
                    type="button"
                    onClick={() => void handleRefreshWorkspaceToken()}
                    disabled={isRefreshingWorkspaceToken}
                    className="min-h-[34px] px-3 rounded-xl border border-amber-400/40 text-amber-200 font-semibold hover:bg-amber-400/10 disabled:opacity-60 cursor-pointer"
                  >
                    {isRefreshingWorkspaceToken ? 'جارٍ التجديد…' : 'تجديد الربط'}
                  </button>
                )}
                {!showRevokedBanner && (
                  <button
                    type="button"
                    onClick={() => {
                      setPermanentLinkHintDismissed(true);
                      try {
                        localStorage.setItem('dayrhythm_permanent_link_hint_dismissed_v1', '1');
                      } catch {
                        // ignore
                      }
                    }}
                    aria-label="إخفاء"
                    className="min-h-[34px] px-2 rounded-xl text-zinc-500 hover:text-zinc-300 cursor-pointer"
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {queuedGoogleOpsCount > 0 && (
          <div className="max-w-[1380px] mx-auto px-3 sm:px-6 pt-3">
            <div className="rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2 text-xs text-zinc-300">
              ⏳ {queuedGoogleOpsCount} تعديل مستني النت — هيتنفذوا في Google لوحدهم أول ما الاتصال يرجع.
            </div>
          </div>
        )}

        {failedGoogleOps.length > 0 && (
          <div className="max-w-[1380px] mx-auto px-3 sm:px-6 pt-3">
            <div className="rounded-xl border border-rose-400/35 bg-rose-400/[0.06] px-4 py-2.5 text-xs text-rose-200 space-y-1.5">
              <div className="font-semibold">⚠️ تعذر تنفيذ {failedGoogleOps.length} تعديل في Google:</div>
              {failedGoogleOps.map((op) => (
                <div key={op.id} className="flex flex-wrap items-center justify-between gap-2 text-rose-100/90">
                  <span>
                    {op.kind === 'calendar' ? '📅' : '☑️'}{' '}
                    {op.actions.map((act) => act.title).filter(Boolean).join('، ') || 'تعديل'} ({op.status}) — {op.errorMessage}
                  </span>
                  <div className="flex items-center gap-2">
                    <button type="button" onClick={() => retryFailedGoogleOp(op.id)} className="underline hover:text-white cursor-pointer">
                      إعادة المحاولة
                    </button>
                    <button type="button" onClick={() => dismissFailedGoogleOp(op.id)} className="text-rose-300 hover:text-white cursor-pointer" aria-label="إغلاق">
                      ✕
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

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
        handleExecuteTaskActions={handleExecuteTaskActions}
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
