import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';

const ARM_GUARD_MS = 250;
const AUTO_RESET_MS = 3000;

export interface ArmedDeleteButtonProps {
  label?: string;
  onConfirm: () => void;
  className?: string;
}

/** Two-step safe delete: 1st tap arms, 2nd tap (>=250ms) deletes; resets after 3s, blur, or Escape. */
export const ArmedDeleteButton: React.FC<ArmedDeleteButtonProps> = ({ label = 'حذف', onConfirm, className = '' }) => {
  const [armed, setArmed] = useState(false);
  const armedAtRef = useRef(0);
  const timerRef = useRef<number | null>(null);

  const disarm = useCallback(() => {
    setArmed(false);
    if (timerRef.current !== null) { window.clearTimeout(timerRef.current); timerRef.current = null; }
  }, []);

  useEffect(() => disarm, [disarm]);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const now = Date.now();
    if (!armed) {
      armedAtRef.current = now;
      setArmed(true);
      haptic('tick');
      timerRef.current = window.setTimeout(disarm, AUTO_RESET_MS);
      return;
    }
    if (now - armedAtRef.current < ARM_GUARD_MS) return;
    disarm();
    haptic('click');
    onConfirm();
  };

  return (
    <button
      type="button"
      aria-label={armed ? 'اضغط مرة أخرى للحذف' : label}
      aria-pressed={armed}
      onPointerDown={(e) => e.stopPropagation()}
      onClick={handleClick}
      onBlur={disarm}
      onKeyDown={(e) => { if (e.key === 'Escape' && armed) { e.preventDefault(); e.stopPropagation(); disarm(); } }}
      className={`flex min-h-11 min-w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-[background-color,color] duration-150 ${
        armed ? 'border-rose-500/40 bg-rose-500/15 text-rose-400' : 'border-transparent text-[var(--text-muted)] hover:text-[var(--text-primary)]'
      } ${className}`.trim()}
    >
      <Trash2 strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />
    </button>
  );
};
