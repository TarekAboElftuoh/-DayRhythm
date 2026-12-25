import React from 'react';
import type { PomodoroState } from '../../types/dayrhythm';
import { getPomodoroTickRemaining } from '../../app/pomodoroTickStore';
import { useCapsuleTimerState, type CapsuleInput } from '../../app/useCapsuleTimerState';
import { liveFocusSessionSnapshot } from '../../engines/focus/focusNativeActions';
import { FloatingPiPCapsule, type FloatingPiPProps } from './types';

type PassedOn = Pick<FloatingPiPProps, 'phoneBattery' | 'capsulePrefs' | 'onChangeCapsulePrefs' | 'onQuickLogWater'
  | 'nextMedicationQuick' | 'onQuickTakeMedication' | 'onOpenDashboard'>;

/** The desktop capsule with its own minute countdown, so a tick stops here instead of re-rendering the app. */
export const LiveCapsule: React.FC<PassedOn & { capsuleInput: CapsuleInput; pomodoro: PomodoroState }> = ({
  capsuleInput, pomodoro, ...rest
}) => {
  const capsule = useCapsuleTimerState(capsuleInput);
  return (
    <FloatingPiPCapsule
      nextEmoji={capsule.emoji}
      nextTitle={capsule.title}
      statusLabel={capsule.statusLabel}
      sourceKind={capsule.sourceKind}
      countdownText={capsule.countdownText}
      isNow={capsule.isNow}
      isUrgent={capsule.isUrgent}
      progressRatio={capsule.progressRatio}
      targetEpochMs={capsule.targetEpochMs}
      durationSeconds={capsule.durationSeconds}
      calendarTrack={capsule.calendarTrack}
      taskTrack={capsule.taskTrack}
      upcomingQueue={capsule.upcomingQueue}
      focusSession={liveFocusSessionSnapshot(pomodoro, pomodoro.isRunning ? getPomodoroTickRemaining(pomodoro.remainingSeconds) : pomodoro.remainingSeconds)}
      {...rest}
    />
  );
};
