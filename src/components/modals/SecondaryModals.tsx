import React, { Suspense, useRef } from 'react';
import type { PomodoroState } from '../../types/dayrhythm';
import { sendEntity } from '../../services/spircClient';
import { getPomodoroTickRemaining } from '../../app/pomodoroTickStore';
import { TravelModeModal, SmartCatchUpModal, PomodoroModal, LogoPickerModal, type AppModalsProps } from './types';

function useOpenedOnce(isOpen: boolean): boolean {
  const openedRef = useRef(isOpen);
  if (isOpen) openedRef.current = true;
  return openedRef.current;
}

export const SecondaryModals: React.FC<{ p: AppModalsProps }> = ({ p }) => {
  const {
    isTravelModalOpen, setIsTravelModalOpen, travelState, liveBlocks, medications, habits,
    activeLocation, lifeProfile, todayCairoIso, handleApplyTravel, handleDisableTravel,
    isCatchUpModalOpen, setIsCatchUpModalOpen, activeTimeZone, undoSnapshot,
    handleCommitReflow, handleUndoReflow,
    isPomodoroModalOpen, setIsPomodoroModalOpen, pomodoro, setPomodoro, pushToTasksVaultImmediately,
    isLogoPickerOpen, setIsLogoPickerOpen, selectedLogoId, handleSelectBrandLogo, handleResetBrandLogo,
  } = p;
  const travelOpened = useOpenedOnce(isTravelModalOpen);
  const catchUpOpened = useOpenedOnce(isCatchUpModalOpen);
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

      {catchUpOpened && (
        <Suspense fallback={null}>
          <SmartCatchUpModal
            isOpen={isCatchUpModalOpen}
            onClose={() => setIsCatchUpModalOpen(false)}
            blocks={liveBlocks}
            activeTimeZone={activeTimeZone}
            hasUndoSnapshot={!!undoSnapshot}
            onCommitReflow={handleCommitReflow}
            onUndoToOriginal={handleUndoReflow}
          />
        </Suspense>
      )}

      {pomodoroOpened && (
        <Suspense fallback={null}>
          <PomodoroModal
            isOpen={isPomodoroModalOpen}
            onClose={() => setIsPomodoroModalOpen(false)}
            state={pomodoro}
            onToggleRun={() =>
              setPomodoro((p) => {
                const rem = p.isRunning ? getPomodoroTickRemaining(p.remainingSeconds) : p.remainingSeconds;
                const next = { ...p, remainingSeconds: rem, isRunning: !p.isRunning };
                sendEntity('timer', 'pomodoro', next);
                void pushToTasksVaultImmediately({ pomodoro: next });
                return next;
              })
            }
            onReset={() =>
              setPomodoro((p) => {
                const next: PomodoroState = {
                  ...p,
                  phase: 'focus',
                  remainingSeconds: p.presetMinutes * 60,
                  totalSeconds: p.presetMinutes * 60,
                  isRunning: false,
                };
                sendEntity('timer', 'pomodoro', next);
                void pushToTasksVaultImmediately({ pomodoro: next });
                return next;
              })
            }
            onSelectPreset={(minutes) =>
              setPomodoro((p) => {
                const next: PomodoroState = {
                  ...p,
                  phase: minutes === 5 ? 'break' : 'focus',
                  presetMinutes: minutes,
                  remainingSeconds: minutes * 60,
                  totalSeconds: minutes * 60,
                  isRunning: false,
                };
                sendEntity('timer', 'pomodoro', next);
                void pushToTasksVaultImmediately({ pomodoro: next });
                return next;
              })
            }
            onFastForwardTest={() =>
              setPomodoro((p) => ({
                ...p,
                phase: 'focus',
                remainingSeconds: 3,
                totalSeconds: p.presetMinutes * 60,
                isRunning: true,
              }))
            }
          />
        </Suspense>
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
