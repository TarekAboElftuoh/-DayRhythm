import React from 'react';
import { Timer } from 'lucide-react';
import type { PomodoroState } from '../../types/dayrhythm';
import { usePomodoroRemainingSeconds } from '../../app/pomodoroTickStore';
import { Pressable } from '../ui/Pressable';

const RING_R = 9;
const RING_C = 2 * Math.PI * RING_R;

/** Phones: a 44px icon that adds no height. Desktop: a quiet pill with a progress ring while running. */
export const PomodoroHeroButton: React.FC<{
  pomodoro: PomodoroState;
  onOpenPomodoro: () => void;
  compact?: boolean;
}> = ({ pomodoro, onOpenPomodoro, compact = false }) => {
  const remainingSeconds = usePomodoroRemainingSeconds(pomodoro);
  const running = pomodoro.isRunning;
  const time = `${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, '0')}`;
  const left = pomodoro.totalSeconds > 0 ? Math.min(1, remainingSeconds / pomodoro.totalSeconds) : 0;

  return (
    <Pressable
      type="button"
      onClick={onOpenPomodoro}
      aria-label={running ? `بومودورو ${time}` : 'بومودورو'}
      title="بومودورو"
      className={`glass-pill flex cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-mono-tabular text-xs font-medium ${
        compact ? `-my-3 h-11 min-w-11 shrink-0 ${running ? 'px-3' : 'px-0'}` : 'col-start-1 h-9 px-3.5 md:text-sm'
      } ${running ? 'text-[var(--dr-aqua)]' : 'text-[var(--text-muted)]'}`}
    >
      {running && !compact ? (
        <span className="relative flex size-6 shrink-0 items-center justify-center">
          <svg viewBox="0 0 24 24" className="absolute inset-0 -rotate-90" aria-hidden="true">
            <circle cx="12" cy="12" r={RING_R} fill="none" stroke="var(--dr-hairline)" strokeWidth="2" />
            <circle
              cx="12" cy="12" r={RING_R} fill="none" stroke="var(--dr-aqua)" strokeWidth="2" strokeLinecap="round"
              strokeDasharray={RING_C} strokeDashoffset={RING_C * (1 - left)}
            />
          </svg>
          <Timer strokeWidth={1.75} className="size-3" aria-hidden="true" />
        </span>
      ) : (
        <Timer strokeWidth={1.75} className="size-4 shrink-0" aria-hidden="true" />
      )}
      {running ? <bdi dir="ltr">{time}</bdi> : !compact && <span>تركيز</span>}
    </Pressable>
  );
};
