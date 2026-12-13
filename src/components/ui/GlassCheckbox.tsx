import { Check } from 'lucide-react';

export interface GlassCheckboxProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  disabled?: boolean;
  tone?: 'accent' | 'success' | 'danger';
  id?: string;
  className?: string;
}

/** 22px box inside a 44px target. Callers own haptics. */
export function GlassCheckbox({
  checked, onChange, ariaLabel, ariaLabelledBy, disabled = false, tone = 'accent', id, className = '',
}: GlassCheckboxProps) {
  return (
    <button
      id={id}
      type="button"
      role="checkbox"
      aria-checked={checked}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`dr-press dr-press--chip glass-check glass-check--${tone} inline-flex size-11 shrink-0 cursor-pointer items-center justify-center rounded-xl disabled:cursor-not-allowed disabled:opacity-45 ${className}`.trim()}
    >
      <span aria-hidden="true" className="glass-check__box dr-rim">
        <Check className="glass-check__mark size-4" strokeWidth={3} />
      </span>
    </button>
  );
}
