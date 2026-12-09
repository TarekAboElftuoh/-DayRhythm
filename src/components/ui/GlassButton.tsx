import React from 'react';

export type GlassButtonVariant = 'default' | 'primary' | 'ghost' | 'danger' | 'success' | 'pill' | 'pill-active';
export type GlassButtonSize = 'sm' | 'md' | 'icon';

export interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: GlassButtonVariant;
  size?: GlassButtonSize;
}

const VARIANT_CLASSES: Record<GlassButtonVariant, string> = {
  default: 'glass-btn',
  primary: 'glass-btn glass-btn--primary font-semibold',
  ghost: 'glass-btn glass-btn--ghost',
  danger: 'glass-btn glass-btn--danger',
  success: 'glass-btn glass-btn--success',
  pill: 'glass-pill',
  'pill-active': 'glass-pill glass-pill-active text-white',
};

const SIZE_CLASSES: Record<GlassButtonSize, string> = {
  sm: 'min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs rounded-xl',
  md: 'min-h-[44px] px-4 py-2 text-sm rounded-xl',
  icon: 'min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] p-2 rounded-xl',
};

/** Unified frosted-glass button primitive supporting DayRhythm dark & sun themes. */
export const GlassButton = React.forwardRef<HTMLButtonElement, GlassButtonProps>(
  ({ variant = 'default', size = 'md', type = 'button', className = '', children, ...rest }, ref) => (
    <button
      ref={ref}
      type={type}
      className={`inline-flex items-center justify-center gap-1.5 cursor-pointer select-none disabled:opacity-45 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim()}
      {...rest}
    >
      {children}
    </button>
  ),
);

GlassButton.displayName = 'GlassButton';
