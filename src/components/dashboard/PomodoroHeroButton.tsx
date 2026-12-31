import React from 'react';
import { Timer } from 'lucide-react';
import type { PomodoroState } from '../../types/dayrhythm';
import { usePomodoroRemainingSeconds } from '../../app/pomodoroTickStore';
import { Pressable } from '../ui/Pressable';
import { useTr } from '../../engines/i18nLive';

const RING_R = 9;
const RING_C = 2 * Math.PI * RING_R;

export const PomodoroHeroButton: React.FC<{
  pomodoro: PomodoroState;
  onOpenPomodoro: () => void;
}> = ({ pomodoro, onOpenPomodoro }) => {
  const tr = useTr();
  const remainingSeconds = usePomodoroRemainingSeconds(pomodoro);
  const running = pomodoro.isRunning;
  const time = `${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, '0')}`;
  const left = pomodoro.totalSeconds > 0 ? Math.min(1, remainingSeconds / pomodoro.totalSeconds) : 0;

  return (
    <Pressable
      type="button"
      onClick={onOpenPomodoro}
      aria-label={running ? tr(`مؤقت التركيز ${time}`, `Focus timer ${time}`) : tr('تركيز', 'Focus')}
      title={tr('مؤقت التركيز', 'Focus timer')}
      className={`glass-pill flex min-h-11 min-w-[5.5rem] sm:min-w-[6.5rem] cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-xl px-2 sm:px-4 font-mono-tabular text-xs md:text-sm font-medium ${running ? 'text-[var(--dr-aqua)]' : 'text-[var(--dr-control-ink)] sun:text-ink'}`}
    >
      {running ? (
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
      {running ? <bdi dir="ltr">{time}</bdi> : <span>{tr('تركيز', 'Focus')}</span>}
    </Pressable>
  );
};
