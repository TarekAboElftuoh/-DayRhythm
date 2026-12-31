import React, { Suspense } from 'react';
import { AnimatePresence, m, useIsPresent, useReducedMotion } from 'framer-motion';
// Reserve the Assistant shell during the first lazy load.
import '../components/GeminiAssistantView.css';
import { ErrorBoundary } from '../components/ErrorBoundary';
import { AppDashboardTab } from './AppDashboardTab';
import { Skeleton } from '../components/ui/Skeleton';
import type { AppControllerModel } from './useAppController';
import { UndoHost } from '../components/ui/UndoPill';
import { AppAssistantTab, preloadAssistant } from './AppAssistantTab';
import { preloadable } from '../components/ui/preloadable';
import { runWhenIdle } from '../components/ui/useDeferredSheet';
import { resolveNavPlatform } from '../services/platform';
import { useTabScroll } from './useTabScroll';

const importPhone = () => import('../components/MobilePreviewView').then((m) => ({ default: m.MobilePreviewView }));
const importOverlay = () => import('../components/OverlaySimulatorView').then((m) => ({ default: m.OverlaySimulatorView }));
const { Component: MobilePreviewView, preload: preloadPhone } = preloadable(importPhone);
const { Component: OverlaySimulatorView, preload: preloadOverlay } = preloadable(importOverlay);

// Only the current panel sets the scroll height. The leaving one stays where it was on screen (--dr-tab-shift).
// It fades out above the new panel, which is opaque at once: two half-faded panels would dip to black.
const LEAVING = 'pointer-events-none absolute inset-x-0 top-[var(--dr-tab-shift,0px)] z-30 overflow-clip';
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
        ? `${LEAVING} flex flex-col h-[var(--chat-height)]`
        : `${LEAVING} bottom-0`}
      initial={false}
      animate={{ opacity: active === false ? 0 : 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: reduced || visible ? 0 : 0.16, ease: 'easeOut' }}
    >
      {children}
    </m.div>
  );
}

export const AppMainTabs: React.FC<{ a: AppControllerModel }> = ({ a }) => {
  const {
    activeTab, lastDeletedBlock, shakeUndoSecondsLeft, handleTriggerShakeUndo, hydrationToday, quietMode,
    batteryGuard, phoneBattery, phoneChargeLimitPct, handleUpdatePhoneChargeLimit, smartChargeAlertEnabled,
    handleToggleSmartChargeAlertEnabled, lifeProfile, handleDetectGpsLocation, isDetectingGps, liveBlocks,
    alarmRinging, handleToggleBypassCharging, handleDismissTwoWay, handleTriggerRing, handleSimulateCharge90,
    handleSimulatePowerDisconnect, handleSimulateBedtimeLowBattery, deviceSettings, handleUpdateDeviceSettings,
    activeLocation, activeTimeZone, dailyRhythmPlan, handleSetVibrateFamilies, handleCheckAppUpdates,
    isCheckingUpdates, availableUpdate, stealthAudioOnly, setStealthAudioOnly, handleSimulateWindowsWake,
    capsulePrefs, handleUpdateCapsulePrefs, hasOpenedAssistantRef,
  } = a;

  const tabsRef = useTabScroll(activeTab);
  // A first visit must not flash a skeleton.
  React.useEffect(() => runWhenIdle(() => {
    for (const load of [preloadAssistant, resolveNavPlatform() === 'mobile' ? preloadPhone : preloadOverlay]) {
      void load().catch(() => undefined);
    }
  }), []);

  return (
    <div ref={tabsRef} className="relative flex min-w-0 flex-col">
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
            hydrationToday={hydrationToday}
            quietMode={quietMode}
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
            onCheckAppUpdates={handleCheckAppUpdates}
            isCheckingUpdates={isCheckingUpdates}
            availableUpdate={availableUpdate}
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
            onCheckAppUpdates={handleCheckAppUpdates}
            isCheckingUpdates={isCheckingUpdates}
            availableUpdate={availableUpdate}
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
            }><AppAssistantTab a={a} isActive={activeTab === 'assistant'} /></Suspense></ErrorBoundary></TabPanel>)}
        </AnimatePresence>
    </div>
  );
};
