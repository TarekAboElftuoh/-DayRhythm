import React, { useEffect, useRef, useState } from 'react';
import { m, useReducedMotion } from 'framer-motion';
import { Circle, CircleCheck } from 'lucide-react';

export const INK_EASE = [0.22, 1, 0.36, 1] as const;
export const CHECK_FADE_DURATION_S = 0.12;
export const INK_STROKE_DURATION_S = 0.18;
export const INK_STROKE_DELAY_S = 0.1;

export function isMultilineHeight(heightPx: number, lineHeightPx: number): boolean {
  const line = Number.isFinite(lineHeightPx) && lineHeightPx > 0 ? lineHeightPx : 24;
  return heightPx > line * 1.45;
}

export interface CompletionCheckIconProps {
  completed: boolean;
  sizeClassName?: string;
  uncheckedClassName?: string;
  checkedClassName?: string;
}

export const CompletionCheckIcon: React.FC<CompletionCheckIconProps> = ({
  completed,
  sizeClassName = 'h-4 w-4',
  uncheckedClassName = '',
  checkedClassName = 'text-[var(--dr-success)]',
}) => {
  const reduced = Boolean(useReducedMotion());
  const transition = { duration: CHECK_FADE_DURATION_S, ease: INK_EASE };
  const hiddenScale = reduced ? 1 : 0.8;

  return (
    <span aria-hidden="true" className={`relative inline-flex items-center justify-center ${sizeClassName}`}>
      <m.span
        initial={false}
        animate={{ opacity: completed ? 0 : 1, scale: completed ? hiddenScale : 1 }}
        transition={transition}
        className="absolute inset-0 inline-flex items-center justify-center"
      >
        <Circle strokeWidth={1.75} className={`${sizeClassName} ${uncheckedClassName}`.trim()} />
      </m.span>
      <m.span
        initial={false}
        animate={{ opacity: completed ? 1 : 0, scale: completed ? 1 : hiddenScale }}
        transition={transition}
        className="absolute inset-0 inline-flex items-center justify-center"
      >
        <CircleCheck strokeWidth={1.75} className={`${sizeClassName} ${checkedClassName}`.trim()} />
      </m.span>
    </span>
  );
};

export interface InkStrikeTitleProps {
  completed: boolean;
  multilineCapable?: boolean;
  className?: string;
  children: React.ReactNode;
}

export const InkStrikeTitle: React.FC<InkStrikeTitleProps> = ({
  completed,
  multilineCapable = false,
  className = '',
  children,
}) => {
  const reduced = Boolean(useReducedMotion());
  const textRef = useRef<HTMLSpanElement>(null);
  const [isMultiline, setIsMultiline] = useState(false);

  useEffect(() => {
    if (!multilineCapable || typeof ResizeObserver === 'undefined') return;
    const el = textRef.current;
    if (!el) return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      if (!entry) return;
      const lineHeight = parseFloat(getComputedStyle(el).lineHeight);
      const next = isMultilineHeight(entry.contentRect.height, lineHeight);
      setIsMultiline((prev) => (prev === next ? prev : next));
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [multilineCapable]);

  const useFallbackStrike = multilineCapable && isMultiline;
  const strokeTransition = reduced
    ? { duration: CHECK_FADE_DURATION_S, ease: INK_EASE }
    : { duration: INK_STROKE_DURATION_S, delay: completed ? INK_STROKE_DELAY_S : 0, ease: INK_EASE };

  return (
    <span
      className={`block transition-colors duration-200 ${completed ? 'text-[var(--text-muted)]' : 'text-ink'} ${className}`.trim()}
    >
      <span
        ref={textRef}
        className={`relative inline-block max-w-full align-top transition-opacity duration-150 ${
          multilineCapable ? '[overflow-wrap:anywhere]' : 'truncate'
        } ${useFallbackStrike && completed ? 'line-through opacity-75' : ''}`}
      >
        {children}
        {!useFallbackStrike && (
          <m.span
            aria-hidden="true"
            initial={false}
            animate={reduced ? { opacity: completed ? 1 : 0, scaleX: 1 } : { opacity: completed ? 0.85 : 0, scaleX: completed ? 1 : 0 }}
            transition={strokeTransition}
            style={{ originX: 1, originY: 0.5 }}
            className="pointer-events-none absolute inset-x-0 top-1/2 -mt-[0.75px] h-[1.5px] rounded-full bg-current origin-right"
          />
        )}
      </span>
    </span>
  );
};
