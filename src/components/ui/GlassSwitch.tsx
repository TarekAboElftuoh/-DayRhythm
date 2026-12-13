import React from 'react';

export interface GlassSwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  ariaLabel?: string;
  ariaLabelledBy?: string;
  size?: 'sm' | 'md';
  className?: string;
  id?: string;
}

/** Accessible frosted-glass toggle switch with GPU-only thumb slide & >=44px mobile hit area. */
export const GlassSwitch: React.FC<GlassSwitchProps> = ({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
  ariaLabelledBy,
  size = 'md',
  className = '',
  id,
}) => (
  <button
    id={id}
    type="button"
    role="switch"
    aria-checked={checked}
    aria-label={ariaLabel}
    aria-labelledby={ariaLabelledBy}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    className={`dr-press glass-switch ${size === 'sm' ? 'glass-switch--sm' : ''} ${className}`.trim()}
  >
    <span aria-hidden="true" className="glass-switch__thumb" />
  </button>
);
