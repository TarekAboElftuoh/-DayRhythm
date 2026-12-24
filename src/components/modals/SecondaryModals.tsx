import React, { Suspense, useRef } from 'react';
import type { PomodoroState } from '../../types/dayrhythm';
import { sendEntity } from '../../services/spircClient';
import { getPomodoroTickRemaining } from '../../app/pomodoroTickStore';
import { TravelModeModal, PomodoroModal, LogoPickerModal, type AppModalsProps } from './types';
import { FocusIdleReturnPrompt } from '../focus/FocusIdleReturnPrompt';

function useOpenedOnce(isOpen: boolean): boolean {
  const openedRef = useRef(isOpen);
  if (isOpen) openedRef.current = true;
  return openedRef.current;
}

export const SecondaryModals: React.FC<{ p: AppModalsProps }> = ({ p }) => {
  const {
    isTravelModalOpen, setIsTravelModalOpen, travelState, liveBlocks, medications, habits,
    activeLocation, lifeProfile, todayCairoIso, handleApplyTravel, handleDisableTravel,
    isPomodoroModalOpen, setIsPomodoroModalOpen, pomodoro, focusController, setPomodoro, pushToTasksVaultImmediately,
    isLogoPickerOpen, setIsLogoPickerOpen, selectedLogoId, handleSelectBrandLogo, handleResetBrandLogo,
  } = p;
  const travelOpened = useOpenedOnce(isTravelModalOpen);
  const pomodoroOpened = useOpenedOnce(isPomodoroModalOpen);
  const logoOpened = useOpenedOnce(isLogoPickerOpen);
  return (
    <>
      {travelOpened && (
        <Suspense fallback={null}>
          <TravelModeModal
            isOpen={isTravelModalOpen}
            onClose={() => setIsTravelModalOpen(false)}
            travelState={travelState}
            scheduleBlocks={liveBlocks}
            medications={medications}
            habits={habits}
            currentLocation={activeLocation}
            adhanLeadMinutes={lifeProfile.adhanLeadMinutes}
            todayIso={todayCairoIso}
            onApplyTravel={handleApplyTravel}
            onDisableTravel={handleDisableTravel}
          />
        </Suspense>
      )}

      {pomodoroOpened && (
        <Suspense fallback={null}>
          <PomodoroModal
            isOpen={isPomodoroModalOpen}
            onClose={() => setIsPomodoroModalOpen(false)}
            state={pomodoro}
            focus={focusController}
            onToggleRun={() => {
              if (focusController) { focusController.toggleRun(null); return; }
              setPomodoro((prev) => {
                const rem = prev.isRunning ? getPomodoroTickRemaining(prev.remainingSeconds) : prev.remainingSeconds;
                const next = { ...prev, remainingSeconds: rem, isRunning: !prev.isRunning, endsAtMs: null };
                sendEntity('timer', 'pomodoro', next);
                void pushToTasksVaultImmediately({ pomodoro: next });
                return next;
              });
            }}
            onReset={() => {
              if (focusController) { focusController.resetFocus(); return; }
              setPomodoro((prev) => {
                const focusMin = prev.presetMinutes === 50 ? 50 : 25;
                const sec = prev.phase === 'break' ? 5 * 60 : focusMin * 60;
                const next: PomodoroState = { ...prev, presetMinutes: focusMin, remainingSeconds: sec, totalSeconds: sec, isRunning: false, focusSession: null };
                sendEntity('timer', 'pomodoro', next);
                void pushToTasksVaultImmediately({ pomodoro: next });
                return next;
              });
            }}
            onSelectPreset={(minutes) => {
              if (focusController) { focusController.selectPreset(minutes); return; }
              setPomodoro((prev) => {
                const next: PomodoroState = {
                  ...prev,
                  phase: minutes === 5 ? 'break' : 'focus',
                  presetMinutes: minutes === 5 ? (prev.presetMinutes === 50 ? 50 : 25) : minutes,
                  remainingSeconds: minutes * 60,
                  totalSeconds: minutes * 60,
                  isRunning: false,
                  focusSession: null,
                };
                sendEntity('timer', 'pomodoro', next);
                void pushToTasksVaultImmediately({ pomodoro: next });
                return next;
              });
            }}
          />
        </Suspense>
      )}

      {focusController?.idleReturnPrompt && focusController.resumeFromIdle && focusController.keepPausedFromIdle && (
        <FocusIdleReturnPrompt
          prompt={focusController.idleReturnPrompt}
          onResume={focusController.resumeFromIdle}
          onKeepPaused={focusController.keepPausedFromIdle}
        />
      )}

      {logoOpened && (
        <Suspense fallback={null}>
          <LogoPickerModal
            isOpen={isLogoPickerOpen}
            selectedLogoId={selectedLogoId}
            onSelectLogo={handleSelectBrandLogo}
            onResetDefault={handleResetBrandLogo}
            onClose={() => setIsLogoPickerOpen(false)}
          />
        </Suspense>
      )}
    </>
  );
};
