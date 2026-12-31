import React from 'react';
import type { AppLanguage } from '../../types/dayrhythm';
import { isInRect } from './cardHitZones';

/** Move grip of an active card: starts the drag at once, without the body's hold delay. */
export const CardGrip: React.FC<{
  language: AppLanguage;
  coarse: boolean;
  isMicro: boolean;
  isTiny: boolean;
  isDragging?: boolean;
  onStart: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerMove?: (e: React.PointerEvent<HTMLElement>) => void;
  onPointerEnd?: (e: React.PointerEvent<HTMLElement>) => void;
}> = ({ language, coarse, isMicro, isTiny, isDragging, onStart, onPointerMove, onPointerEnd }) => (
  <div
    role="button"
    tabIndex={-1}
    aria-label={language === 'ar' ? 'سحب لتحريك الموعد' : 'Drag to move'}
    style={{ touchAction: 'none' }}
    onPointerDown={(e) => {
      // Chrome's touch slop can hand a body press to the grip: check where the finger really is.
      if (e.pointerType !== 'mouse' && !isInRect(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect())) return;
      e.stopPropagation();
      onStart(e);
    }}
    onPointerMove={(e) => { e.stopPropagation(); onPointerMove?.(e); }}
    onPointerUp={(e) => { e.stopPropagation(); onPointerEnd?.(e); }}
    onPointerCancel={(e) => { e.stopPropagation(); onPointerEnd?.(e); }}
    onTouchMove={(e) => { e.stopPropagation(); e.preventDefault(); }}
    className={`dr-press relative touch-none cursor-grab active:cursor-grabbing shrink-0 ${coarse ? 'w-[28px]' : `${isMicro ? 'min-w-[18px]' : 'min-w-[28px]'} after:content-[''] after:absolute after:-inset-x-2 after:-inset-y-5 max-sm:after:min-h-[44px]`} self-stretch flex items-center justify-center`}
  >
    <span
      aria-hidden="true"
      className={`w-[3px] ${isTiny ? 'h-3' : 'h-4'} rounded-full transition-colors ${isDragging ? 'bg-[var(--dr-aqua)]' : 'bg-[var(--text-muted)]/45 sun:bg-[var(--dr-hairline-strong)] group-hover:bg-[var(--dr-aqua)]/70 sun:group-hover:bg-[var(--dr-aqua)]/70'}`}
    />
  </div>
);
