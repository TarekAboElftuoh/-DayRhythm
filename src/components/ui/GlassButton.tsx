import React, { useCallback, useRef } from 'react';
import { cancelSweep, triggerSweep } from '../../hooks/useSweep';

export type GlassButtonVariant = 'default' | 'primary' | 'ghost' | 'danger' | 'success' | 'pill' | 'pill-active';
export type GlassButtonSize = 'sm' | 'md' | 'icon';

export interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: GlassButtonVariant;
  size?: GlassButtonSize;
  /** One-shot light sweep on tap. Defaults to true for primary buttons. */
  sweep?: boolean;
  /** Decorative icon placed on the logical side of the label. */
  icon?: React.ReactNode;
  iconPosition?: 'start' | 'end';
}

const VARIANT_CLASSES: Record<GlassButtonVariant, string> = {
  default: 'glass-btn',
  primary: 'glass-btn glass-btn--primary font-semibold',
  ghost: 'glass-btn glass-btn--ghost',
  danger: 'glass-btn glass-btn--danger',
  success: 'glass-btn glass-btn--success',
  pill: 'glass-pill',
  'pill-active': 'glass-pill glass-pill-active text-ink sun:text-[var(--dr-ink-on-wash)]',
};

const SIZE_CLASSES: Record<GlassButtonSize, string> = {
  sm: 'min-h-[44px] min-w-11 px-3 py-1.5 text-[13px] rounded-xl',
  md: 'min-h-[44px] px-4 py-2 text-sm rounded-xl',
  icon: 'min-h-[44px] min-w-[44px] p-2 rounded-xl',
};

/** Unified frosted-glass button primitive supporting DayRhythm dark & sun themes. */
export const GlassButton = React.forwardRef<HTMLButtonElement, GlassButtonProps>(
  ({ variant = 'default', size = 'md', sweep, icon, iconPosition = 'start', type = 'button', className = '', onClick, children, ...rest }, ref) => {
    const innerRef = useRef<HTMLButtonElement | null>(null);
    const shouldSweep = sweep ?? (variant === 'primary');
    const setRefs = useCallback((node: HTMLButtonElement | null) => {
      if (!node) cancelSweep(innerRef.current);
      innerRef.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    }, [ref]);

    const handleClick: React.MouseEventHandler<HTMLButtonElement> = (e) => {
      if (shouldSweep && !rest['aria-disabled']) triggerSweep(innerRef.current);
      onClick?.(e);
    };

    React.useEffect(() => {
      if (rest.disabled || !shouldSweep) cancelSweep(innerRef.current);
    }, [rest.disabled, shouldSweep]);

    const iconNode = icon && <span aria-hidden="true" className="inline-flex shrink-0">{icon}</span>;

    return (
      <button
        ref={setRefs}
        type={type}
        onClick={handleClick}
        className={`dr-press inline-flex items-center justify-center gap-1.5 cursor-pointer select-none disabled:cursor-not-allowed ${variant === 'primary' ? 'disabled:opacity-100' : 'disabled:opacity-45'} ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim()}
        {...rest}
      >
        {iconPosition === 'start' && iconNode}
        {children}
        {iconPosition === 'end' && iconNode}
      </button>
    );
  },
);

GlassButton.displayName = 'GlassButton';
