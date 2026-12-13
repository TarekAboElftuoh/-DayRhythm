import { forwardRef, type MouseEventHandler, type ReactNode } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import { GlassButton, type GlassButtonProps } from './GlassButton';

export type GlassActionStatus = 'idle' | 'pending' | 'success' | 'error';

export interface GlassActionButtonProps
  extends Omit<GlassButtonProps, 'children' | 'sweep' | 'icon' | 'iconPosition'> {
  /** Controlled by the caller; the button keeps no timers of its own. */
  status: GlassActionStatus;
  labels: { idle: ReactNode } & Partial<Record<Exclude<GlassActionStatus, 'idle'>, ReactNode>>;
}

const STATUSES: readonly GlassActionStatus[] = ['idle', 'pending', 'success', 'error'];
const SWAP = { duration: 0.16, ease: 'easeOut' } as const;
const CELL = 'flex items-center justify-center gap-1.5 [grid-area:1/1]';

/** Async action button: whole labels crossfade, and the width never jumps between them. */
export const GlassActionButton = forwardRef<HTMLButtonElement, GlassActionButtonProps>(
  function GlassActionButton({ status, labels, onClick, className = '', ...rest }, ref) {
    const pending = status === 'pending';
    const shown = labels[status] === undefined ? 'idle' : status;

    // aria-disabled keeps focus and the primary fill; real `disabled` would lose both.
    const handleClick: MouseEventHandler<HTMLButtonElement> = (event) => {
      if (pending) {
        event.preventDefault();
        return;
      }
      onClick?.(event);
    };

    return (
      <>
        <GlassButton
          ref={ref}
          {...rest}
          aria-disabled={pending || rest['aria-disabled']}
          aria-busy={pending}
          data-status={status}
          onClick={handleClick}
          className={`aria-busy:cursor-progress ${className}`.trim()}
        >
          <span className="grid">
            {STATUSES.map((key) => labels[key] !== undefined && (
              <span key={key} aria-hidden="true" className={`invisible ${CELL}`}>{labels[key]}</span>
            ))}
            <AnimatePresence initial={false}>
              <m.span
                key={shown}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={SWAP}
                className={CELL}
              >
                {labels[shown]}
              </m.span>
            </AnimatePresence>
          </span>
        </GlassButton>
        <span role="status" className="sr-only">{status === 'idle' ? null : labels[status]}</span>
      </>
    );
  },
);
