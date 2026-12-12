import React, { useCallback, useRef } from 'react';
import { clearSweepOnEnd, triggerSweep } from '../../hooks/useSweep';

export type GlassButtonVariant = 'default' | 'primary' | 'ghost' | 'danger' | 'success' | 'pill' | 'pill-active';
export type GlassButtonSize = 'sm' | 'md' | 'icon';

export interface GlassButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: GlassButtonVariant;
  size?: GlassButtonSize;
  /** One-shot light sweep on tap. Defaults to true for primary buttons. */
  sweep?: boolean;
}

const VARIANT_CLASSES: Record<GlassButtonVariant, string> = {
  default: 'glass-btn',
  primary: 'glass-btn glass-btn--primary font-semibold',
  ghost: 'glass-btn glass-btn--ghost',
  danger: 'glass-btn glass-btn--danger',
  success: 'glass-btn glass-btn--success',
  pill: 'glass-pill',
  'pill-active': 'glass-pill glass-pill-active text-[var(--dr-aqua)] [html.theme-sun_&]:text-[var(--sun-accent-ink)]',
};

const SIZE_CLASSES: Record<GlassButtonSize, string> = {
  sm: 'min-h-[44px] sm:min-h-0 px-3 py-1.5 text-xs rounded-xl',
  md: 'min-h-[44px] px-4 py-2 text-sm rounded-xl',
  icon: 'min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] p-2 rounded-xl',
};

/** Unified frosted-glass button primitive supporting DayRhythm dark & sun themes. */
export const GlassButton = React.forwardRef<HTMLButtonElement, GlassButtonProps>(
  ({ variant = 'default', size = 'md', sweep, type = 'button', className = '', onClick, onAnimationEnd, children, ...rest }, ref) => {
    const innerRef = useRef<HTMLButtonElement | null>(null);
    const shouldSweep = sweep ?? (variant === 'primary');
    const setRefs = useCallback((node: HTMLButtonElement | null) => {
      innerRef.current = node;
      if (typeof ref === 'function') ref(node);
      else if (ref) ref.current = node;
    }, [ref]);

    const handleClick: React.MouseEventHandler<HTMLButtonElement> = (e) => {
      if (shouldSweep) triggerSweep(innerRef.current);
      onClick?.(e);
    };

    const handleAnimationEnd: React.AnimationEventHandler<HTMLButtonElement> = (e) => {
      if (e.target === innerRef.current) clearSweepOnEnd(innerRef.current, e.animationName);
      onAnimationEnd?.(e);
    };

    return (
      <button
        ref={setRefs}
        type={type}
        onClick={handleClick}
        onAnimationEnd={handleAnimationEnd}
        className={`inline-flex items-center justify-center gap-1.5 cursor-pointer select-none disabled:opacity-45 disabled:cursor-not-allowed ${VARIANT_CLASSES[variant]} ${SIZE_CLASSES[size]} ${className}`.trim()}
        {...rest}
      >
        {children}
      </button>
    );
  },
);

GlassButton.displayName = 'GlassButton';
