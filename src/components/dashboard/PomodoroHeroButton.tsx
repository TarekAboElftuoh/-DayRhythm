import React from 'react';
import { Timer } from 'lucide-react';
import type { PomodoroState } from '../../types/dayrhythm';
import { usePomodoroRemainingSeconds } from '../../app/pomodoroTickStore';
import { Pressable } from '../ui/Pressable';

export const PomodoroHeroButton: React.FC<{
  pomodoro: PomodoroState;
  onOpenPomodoro: () => void;
}> = ({ pomodoro, onOpenPomodoro }) => {
  const remainingSeconds = usePomodoroRemainingSeconds(pomodoro);

  return (
    <Pressable
      type="button"
      onClick={onOpenPomodoro}
      className="col-start-1 glass-btn min-h-[44px] sm:min-h-[38px] px-2 sm:px-3.5 py-1.5 rounded-xl text-xs sm:text-xs md:text-sm font-medium flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap font-mono-tabular"
    >
      <Timer strokeWidth={1.75} className="w-4 h-4 text-zinc-400 shrink-0" />
      <bdi dir="ltr">
        {pomodoro.isRunning
          ? `${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, '0')}`
          : 'بومودورو'}
      </bdi>
    </Pressable>
  );
};
