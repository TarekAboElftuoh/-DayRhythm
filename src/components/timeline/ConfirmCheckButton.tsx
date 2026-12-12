import React, { useEffect, useRef, useState } from 'react';
import { Check } from 'lucide-react';
import { haptic } from '../../services/hapticBridge';

const ARM_MS = 3000;

/** Icon-only completion toggle: the first tap arms it, a second tap within 3s commits. */
export const ConfirmCheckButton: React.FC<{ completed: boolean; disabled?: boolean; onConfirm: () => void }> = ({
  completed, disabled, onConfirm,
}) => {
  const [armed, setArmed] = useState(false);
  const timerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timerRef.current), []);

  const press = () => {
    window.clearTimeout(timerRef.current);
    if (!armed) {
      setArmed(true);
      timerRef.current = window.setTimeout(() => setArmed(false), ARM_MS);
      return;
    }
    setArmed(false);
    haptic('click');
    onConfirm();
  };

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={press}
        aria-label={completed ? 'إلغاء الإتمام' : 'إتمام'}
        className={`flex h-11 w-11 shrink-0 cursor-pointer items-center justify-center rounded-xl border transition-[box-shadow,border-color] duration-150 disabled:cursor-not-allowed disabled:opacity-45 ${
          armed ? 'border-amber-400 ring-2 ring-amber-400/70' : completed ? 'border-[var(--dr-success)]/50' : 'border-white/10 [html.theme-sun_&]:border-[var(--sun-hairline)]'
        }`}
      >
        <Check strokeWidth={2} aria-hidden="true" className={`h-5 w-5 ${completed ? 'text-[var(--dr-success)]' : 'text-[var(--text-primary)]'}`} />
      </button>
      {/* Always mounted: a live region that appears with its text is not announced. */}
      <span aria-live="polite" className="sr-only">{armed ? 'اضغط مرة أخرى للتأكيد' : ''}</span>
    </>
  );
};
