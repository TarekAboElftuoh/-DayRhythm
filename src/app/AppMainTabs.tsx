import React, { Suspense, lazy } from 'react';
import { AnimatePresence, m, useIsPresent, useReducedMotion } from 'framer-motion';
// Reserve the Assistant shell during the first lazy load.
import '../components/GeminiAssistantView.css';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { AppDashboardTab } from './AppDashboardTab';
import { Skeleton } from '../components/ui/Skeleton';
import type { AppControllerModel } from './useAppController';
import { UndoHost } from '../components/ui/UndoPill';
import { useAiRuntimeActions } from './useAiRuntimeActions';
import { isRolloverMode } from '../utils/rolloverMode';

const MobilePreviewView = lazy(() => import('../components/MobilePreviewView').then((m) => ({ default: m.MobilePreviewView })));
const OverlaySimulatorView = lazy(() => import('../components/OverlaySimulatorView').then((m) => ({ default: m.OverlaySimulatorView })));
const GeminiAssistantView = lazy(() => import('../components/GeminiAssistantView').then((m) => ({ default: m.GeminiAssistantView })));

// Only the current panel sets the scroll height. Exits share its origin.
function TabPanel({ active, children, className = '' }: React.PropsWithChildren<{
  active?: boolean;
  className?: string;
}>) {
  const present = useIsPresent();
  const reduced = useReducedMotion();
  const visible = active !== false && present;
  const panel = React.useRef<HTMLDivElement>(null);

  // Keep the chat viewport stable while a taller page fades in underneath it.
  React.useLayoutEffect(() => {
    const node = panel.current;
    if (!active || !node) return;
    const observer = new ResizeObserver(() => {
      node.style.setProperty('--chat-height', node.offsetHeight + 'px');
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, [active]);
  return (
    <m.div
      ref={panel}
      inert={!visible}
      aria-hidden={!visible}
      className={visible ? className : active === false
        ? 'pointer-events-none absolute inset-x-0 top-0 flex flex-col h-[var(--chat-height)] overflow-clip'
        : 'pointer-events-none absolute inset-0 overflow-clip'}
      initial={{ opacity: 0 }}
      animate={{ opacity: active === false ? 0 : 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced ? 0 : 0.19, ease: 'easeOut' }}
    >
      {children}
    </m.div>
  );
}

export const AppMainTabs: React.FC<{ a: AppControllerModel }> = ({ a }) => {
  const {
    activeTab, language, lastDeletedBlock, shakeUndoSecondsLeft, handleTriggerShakeUndo, hydrationToday, medications, quietMode, quietRemainingSec, needsAuth, authUser, isLoggingIn, calendarEvents, dayTasks, loadingEvents, chatMessages, setChatMessages, handleGoogleSignIn, handleGoogleSignOut, refreshWorkspace, handleExecuteCalendarActions, handleExecuteTaskActions, batteryGuard, phoneBattery, phoneChargeLimitPct, handleUpdatePhoneChargeLimit, smartChargeAlertEnabled, handleToggleSmartChargeAlertEnabled, firestoreSynced, googleDriveSynced, lifeProfile, setIsLifeProfileModalOpen, memories, handleDetectGpsLocation, isDetectingGps, creativePlacements, habits, resolvedHabits, liveBlocks, alarmRinging, handleToggleBypassCharging, handleDismissTwoWay, handleTriggerRing, handleSimulateCharge90, handleSimulatePowerDisconnect, handleSimulateBedtimeLowBattery, deviceSettings, handleUpdateDeviceSettings, activeLocation, activeTimeZone, dailyRhythmPlan, nowTickMin, handleSetVibrateFamilies, handleCheckAppUpdates, isCheckingUpdates, availableUpdate, capsuleTimerState, stealthAudioOnly, setStealthAudioOnly, handleSimulateWindowsWake, capsulePrefs, handleUpdateCapsulePrefs, hasOpenedAssistantRef, assistantContextSummary, handleResetChatMode, handleExecuteMedicationActions, handleExecuteCreativeActions, handleExecuteHabitActions, handleUpdateLifeProfile, handleApplyAppSettings, handleApplySettingsPatch, currentSettingsSnapshot, handleExecuteMemoryActions, pendingAssistantPrompt, setPendingAssistantPrompt, handleAddMemory, handleUpdateMemory, handleDeleteMemory, handleSaveCloudApiUrl,
  } = a;
  const ai = useAiRuntimeActions(a);

  return (
    <div className="relative min-w-0">
        <UndoHost />
        <AnimatePresence mode="sync" initial={false}>
        {activeTab === 'dashboard' && (
          <TabPanel key="tab-dashboard"
            className="min-w-0 [&_:focus]:scroll-mt-[calc(72px+env(safe-area-inset-top))] [&_:focus]:scroll-mb-[calc(80px+env(safe-area-inset-bottom)+var(--dr-alert-space,0px)+var(--dr-ime-bottom,0px))] md:[&_:focus]:scroll-mb-8"
          >
            <AppDashboardTab a={a} />
          </TabPanel>
        )}
        {activeTab === 'mobile' && (
          <TabPanel key="tab-mobile">
          <ErrorBoundary sectionTitle="معاينة الهاتف" compact>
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
          /></Suspense></ErrorBoundary>
          </TabPanel>
        )}

        {activeTab === 'overlay' && (
          <TabPanel key="tab-overlay">
          <ErrorBoundary sectionTitle="النافذة العائمة" compact>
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
          /></Suspense></ErrorBoundary>
          </TabPanel>
        )}
        {/* Lazy-load GeminiAssistantView on first visit, then keep persistently mounted */}
        {hasOpenedAssistantRef.current && (
          <TabPanel key="tab-assistant" active={activeTab === 'assistant'}>
            <ErrorBoundary sectionTitle="مساعد Gemini" compact>
            <Suspense fallback={
              <div data-gemini-active={activeTab === 'assistant' || undefined} data-keyboard-open="false">
                <Skeleton className="mx-3 mt-4 h-48 sm:mx-6" lines={3} />
              </div>
            }><GeminiAssistantView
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
            onApplySettingsPatch={async (patch) => {
              await handleApplySettingsPatch(patch);
              const { taskRolloverMode } = patch as { taskRolloverMode?: unknown };
              if (isRolloverMode(taskRolloverMode)) dayTasks.setRolloverMode(taskRolloverMode);
            }}
            currentSettingsSnapshot={currentSettingsSnapshot}
            runtimeActions={ai.runtimeActions}
            dayState={{
              runtime: ai.runtime,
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
            memoryCount={memories.length}
            memories={memories}
            lifeProfile={lifeProfile}
            firestoreSynced={firestoreSynced || googleDriveSynced}
            onAddMemory={handleAddMemory}
            onUpdateMemory={handleUpdateMemory}
            onDeleteMemory={handleDeleteMemory}
            onSaveCloudApiUrl={handleSaveCloudApiUrl}
          /></Suspense></ErrorBoundary></TabPanel>)}
        </AnimatePresence>
    </div>
  );
};
