import React, { Suspense, lazy } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { isMobileDevice } from '../services/platform';
import { AppDashboardTab } from './AppDashboardTab';
import { Skeleton } from '../components/ui/Skeleton';
import type { AppControllerModel } from './useAppController';

const MobilePreviewView = lazy(() => import('../components/MobilePreviewView').then((m) => ({ default: m.MobilePreviewView })));
const OverlaySimulatorView = lazy(() => import('../components/OverlaySimulatorView').then((m) => ({ default: m.OverlaySimulatorView })));
const GeminiAssistantView = lazy(() => import('../components/GeminiAssistantView').then((m) => ({ default: m.GeminiAssistantView })));

export const AppMainTabs: React.FC<{ a: AppControllerModel }> = ({ a }) => {
  const {
    activeTab, language, lastDeletedBlock, shakeUndoSecondsLeft, handleTriggerShakeUndo, hydrationToday, medications, quietMode, quietRemainingSec, needsAuth, authUser, isLoggingIn, calendarEvents, dayTasks, loadingEvents, chatMessages, setChatMessages, handleGoogleSignIn, handleGoogleSignOut, refreshWorkspace, handleExecuteCalendarActions, handleExecuteTaskActions, batteryGuard, phoneBattery, phoneChargeLimitPct, handleUpdatePhoneChargeLimit, smartChargeAlertEnabled, handleToggleSmartChargeAlertEnabled, firestoreSynced, googleDriveSynced, lifeProfile, setIsLifeProfileModalOpen, memories, handleDetectGpsLocation, isDetectingGps, creativePlacements, habits, resolvedHabits, liveBlocks, alarmRinging, handleToggleBypassCharging, handleDismissTwoWay, handleTriggerRing, handleSimulateCharge90, handleSimulatePowerDisconnect, handleSimulateBedtimeLowBattery, deviceSettings, handleUpdateDeviceSettings, activeLocation, activeTimeZone, dailyRhythmPlan, nowTickMin, handleSetVibrateFamilies, handleCheckAppUpdates, isCheckingUpdates, availableUpdate, capsuleTimerState, stealthAudioOnly, setStealthAudioOnly, handleSimulateWindowsWake, capsulePrefs, handleUpdateCapsulePrefs, hasOpenedAssistantRef, assistantContextSummary, handleResetChatMode, handleExecuteMedicationActions, handleExecuteCreativeActions, handleExecuteHabitActions, handleUpdateLifeProfile, handleApplyAppSettings, handleApplySettingsPatch, currentSettingsSnapshot, handleExecuteMemoryActions, pendingAssistantPrompt, setPendingAssistantPrompt, autoStartVoice, setAutoStartVoice, handleAddMemory, handleUpdateMemory, handleDeleteMemory, handleSaveCloudApiUrl,
  } = a;

  return (
    <>
        <AnimatePresence mode="wait" initial={false}>
        {activeTab === 'dashboard' && (
          <m.div
            key="tab-dashboard"
            className="min-w-0 [&_:focus]:scroll-mt-[calc(72px+env(safe-area-inset-top))] [&_:focus]:scroll-mb-[calc(80px+env(safe-area-inset-bottom)+var(--dr-alert-space,0px)+var(--dr-ime-bottom,0px))] md:[&_:focus]:scroll-mb-8"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.19, ease: 'easeOut' }}
          >
            <AppDashboardTab a={a} />
          </m.div>
        )}
        {activeTab === 'mobile' && (
          <m.div
            key="tab-mobile"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.19, ease: 'easeOut' }}
          >
          <Suspense fallback={<Skeleton className="mx-3 mt-4 h-48 sm:mx-6" lines={3} />}><MobilePreviewView
            activeLocation={activeLocation}
            onRefreshGps={handleDetectGpsLocation}
            gpsSyncing={isDetectingGps}
            phoneBattery={phoneBattery}
            upcomingPreview={{
              emoji: capsuleTimerState.emoji,
              title: capsuleTimerState.title,
              countdownText: capsuleTimerState.countdownText,
              statusLabel: capsuleTimerState.statusLabel,
              clockLabel: capsuleTimerState.upcomingQueue?.[0]?.clockLabel || '',
              nextUpText: capsuleTimerState.upcomingQueue?.[1]
                ? `${capsuleTimerState.upcomingQueue[1].emoji} ${capsuleTimerState.upcomingQueue[1].title} (${capsuleTimerState.upcomingQueue[1].clockLabel || capsuleTimerState.upcomingQueue[1].countdownText})`
                : '',
            }}
            hydrationToday={hydrationToday}
            quietMode={quietMode}
            quietRemainingSec={quietRemainingSec}
            batteryGuard={batteryGuard}
            onSimulateCharge90={handleSimulateCharge90}
            onSimulatePowerDisconnect={handleSimulatePowerDisconnect}
            onSimulateBedtimeLowBattery={handleSimulateBedtimeLowBattery}
            onToggleBypassCharging={handleToggleBypassCharging}
            hasShakeUndoActive={!!lastDeletedBlock && shakeUndoSecondsLeft > 0}
            onTriggerShakeUndo={handleTriggerShakeUndo}
            alarmRinging={alarmRinging}
            onTriggerRing={handleTriggerRing}
            onDismissTwoWay={handleDismissTwoWay}
            deviceSettings={deviceSettings}
            onUpdateDeviceSettings={handleUpdateDeviceSettings}
            vibrateSoundFamilies={lifeProfile.vibrateSoundFamilies}
            onChangeVibrateFamilies={handleSetVibrateFamilies}
            phoneChargeLimitPct={phoneChargeLimitPct}
            onUpdatePhoneChargeLimit={handleUpdatePhoneChargeLimit}
            smartChargeAlertEnabled={smartChargeAlertEnabled}
            onToggleSmartChargeAlertEnabled={handleToggleSmartChargeAlertEnabled}
            bedtimeMin={dailyRhythmPlan.bedtimeMin}
            wakeMin={dailyRhythmPlan.wakeMin}
            timeZone={activeTimeZone}
            nowTickMin={nowTickMin}
            onCheckAppUpdates={handleCheckAppUpdates}
            isCheckingUpdates={isCheckingUpdates}
            availableUpdate={availableUpdate}
            firestoreSynced={firestoreSynced || googleDriveSynced}
          /></Suspense>
          </m.div>
        )}

        {activeTab === 'overlay' && (
          <m.div
            key="tab-overlay"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.19, ease: 'easeOut' }}
          >
          <Suspense fallback={<Skeleton className="mx-3 mt-4 h-48 sm:mx-6" lines={3} />}><OverlaySimulatorView
            blocks={liveBlocks}
            batteryGuard={batteryGuard}
            quietMode={quietMode}
            stealthAudioOnly={stealthAudioOnly}
            onToggleStealthAudioOnly={() => {
              const next = !stealthAudioOnly;
              setStealthAudioOnly(next);
              try {
                localStorage.setItem('dayrhythm_stealth_audio_only_v1', next ? '1' : '0');
              } catch {
                // ignore
              }
            }}
            alarmRinging={alarmRinging}
            onTriggerRing={handleTriggerRing}
            onDismissTwoWay={handleDismissTwoWay}
            onSimulateCharge90={handleSimulateCharge90}
            onSimulatePowerDisconnect={handleSimulatePowerDisconnect}
            onSimulateWindowsWake={handleSimulateWindowsWake}
            phoneBattery={phoneBattery}
            phoneChargeLimitPct={phoneChargeLimitPct}
            onChangeChargeLimit={handleUpdatePhoneChargeLimit}
            capsulePrefs={capsulePrefs}
            onChangeCapsulePrefs={handleUpdateCapsulePrefs}
            activeLocation={activeLocation}
            bedtimeMin={dailyRhythmPlan.bedtimeMin}
            wakeMin={dailyRhythmPlan.wakeMin}
            timeZone={activeTimeZone}
            nowTickMin={nowTickMin}
            onCheckAppUpdates={handleCheckAppUpdates}
            isCheckingUpdates={isCheckingUpdates}
            availableUpdate={availableUpdate}
            firestoreSynced={firestoreSynced || googleDriveSynced}
          /></Suspense>
          </m.div>
        )}
        </AnimatePresence>
        {/* Lazy-load GeminiAssistantView on first visit, then keep persistently mounted */}
        {hasOpenedAssistantRef.current && (
          <m.div
            initial={false}
            animate={{ opacity: activeTab === 'assistant' ? 1 : 0 }}
            transition={{ duration: 0.19, ease: 'easeOut' }}
            className={activeTab === 'assistant' ? '' : 'hidden'}
          >
            <ErrorBoundary sectionTitle="مساعد Gemini" compact>
            <Suspense fallback={<Skeleton className="mx-3 mt-4 h-48 sm:mx-6" lines={3} />}><GeminiAssistantView
            isActive={activeTab === 'assistant'}
            language={language}
            activeLocation={activeLocation}
            contextSummary={assistantContextSummary}
            needsAuth={needsAuth}
            authUser={authUser}
            isLoggingIn={isLoggingIn}
            calendarEvents={calendarEvents}
            dayTasks={dayTasks.tasks}
            medications={medications}
            creativePlacements={creativePlacements}
            habits={habits}
            resolvedHabits={resolvedHabits}
            loadingEvents={loadingEvents}
            messages={chatMessages}
            onChangeMessages={setChatMessages}
            onResetChat={handleResetChatMode}
            onGoogleSignIn={handleGoogleSignIn}
            onGoogleSignOut={handleGoogleSignOut}
            onRefreshWorkspace={() => refreshWorkspace()}
            onExecuteCalendarActions={handleExecuteCalendarActions}
            onExecuteTaskActions={handleExecuteTaskActions}
            onExecuteMedicationActions={handleExecuteMedicationActions}
            onExecuteCreativeActions={handleExecuteCreativeActions}
            onExecuteHabitActions={handleExecuteHabitActions}
            onApplyProfileUpdates={handleUpdateLifeProfile}
            onApplyAppSettings={handleApplyAppSettings}
            onApplySettingsPatch={handleApplySettingsPatch}
            currentSettingsSnapshot={currentSettingsSnapshot}
            dayState={{
              dateIso: a.todayCairoIso, location: a.activeLocation, timeZone: a.activeTimeZone,
              plan: a.dailyRhythmPlan, prayers: a.prayers, sunSessions: a.sunlightSessions,
              sunlightSettings: a.sunlightSettings, blocks: a.liveBlocks, hydrationHistory: a.hydrationHistory,
              weather: a.weatherInfo,
              sync: {
                status: a.googleLinkState,
                lastSyncedAt: [a.googleLastSyncedIso, a.gmailLastSyncedIso].sort().pop() || null,
                pendingQueueCount: a.queuedGoogleOpsCount,
              },
            }}
            onExecuteMemoryActions={handleExecuteMemoryActions}
            onOpenLifeProfile={() => setIsLifeProfileModalOpen(true)}
            initialPrompt={pendingAssistantPrompt}
            onConsumeInitialPrompt={() => setPendingAssistantPrompt(null)}
            autoStartVoice={autoStartVoice}
            onConsumeAutoStartVoice={() => setAutoStartVoice(false)}
            memoryCount={memories.length}
            memories={memories}
            lifeProfile={lifeProfile}
            firestoreSynced={firestoreSynced || googleDriveSynced}
            onAddMemory={handleAddMemory}
            onUpdateMemory={handleUpdateMemory}
            onDeleteMemory={handleDeleteMemory}
            onSaveCloudApiUrl={handleSaveCloudApiUrl}
          /></Suspense></ErrorBoundary></m.div>)}
    </>
  );
};
