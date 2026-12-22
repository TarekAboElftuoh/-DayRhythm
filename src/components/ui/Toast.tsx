import React, { useLayoutEffect, useRef } from 'react';
import { feedbackPosition, getUndoDock } from './UndoPill';
import { createPortal } from 'react-dom';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { shouldDismiss } from './swipeDismiss';
import { CircleCheck, TriangleAlert, CircleX, Info } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

const TONE: Record<ToastTone, { Icon: typeof Info; iconClass: string }> = {
  success: { Icon: CircleCheck, iconClass: 'text-[var(--dr-success)]' },
  error: { Icon: CircleX, iconClass: 'text-[var(--dr-danger)]' },
  warning: { Icon: TriangleAlert, iconClass: 'text-[var(--dr-warning)]' },
  info: { Icon: Info, iconClass: 'text-[var(--dr-aqua)]' },
};

type ToastProps = { message: string; tone?: ToastTone; onDismiss?: () => void };

function ToastContent({ message, tone = 'info', onDismiss }: ToastProps) {
  const toastRef = useRef<HTMLDivElement>(null);
  const { Icon, iconClass } = TONE[tone];
  const reduced = !!useReducedMotion();

  useLayoutEffect(() => {
    const toast = toastRef.current;
    if (!toast) return;

    const dock = getUndoDock();
    const sync = () => {
      const height = dock.inert ? 0 : dock.offsetHeight;
      toast.style.setProperty('--undo-offset', height ? (height + 8) + 'px' : '0px');
    };
    sync();
    const resize = new ResizeObserver(sync);
    resize.observe(dock);
    const changes = new MutationObserver(sync);
    changes.observe(dock, { attributeFilter: ['inert'] });
    return () => {
      changes.disconnect();
      resize.disconnect();
    };
  }, []);

  return (
    <div
      ref={toastRef}
      role="status" data-dr-toast=""
      className={feedbackPosition + ' z-[320] mx-auto w-fit max-w-[min(32rem,calc(100%-3.5rem))]'}
    >
      {/* Only the card takes pointers; the positioned shell lets taps through. */}
      <m.div
        drag={onDismiss ? 'x' : false}
        dragSnapToOrigin
        onDragEnd={(_, info) => {
          if (shouldDismiss(info.offset.x, info.velocity.x)) onDismiss?.();
        }}
        style={{ touchAction: 'pan-y' }}
        initial={reduced ? { opacity: 0 } : { y: 12, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={reduced ? { opacity: 0 } : { y: 12, opacity: 0 }}
        transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 36 }}
        className={`flex min-h-11 items-center gap-2 rounded-xl border border-hairline bg-[var(--dr-modal-surface)] px-4 py-3 text-[13px] font-medium text-ink ${onDismiss ? 'pointer-events-auto' : ''}`}
      >
        <Icon className={`w-4 h-4 shrink-0 ${iconClass}`} strokeWidth={1.75} aria-hidden="true" />
        <span dir="auto" className="min-w-0 break-words">{message}</span>
      </m.div>
    </div>
  );
}

export function Toast(props: ToastProps) {
  if (typeof document === 'undefined') return null;
  // Keep the last message mounted while it exits so the card fades out instead of vanishing.
  return createPortal(
    <>
      <style>{`
        @layer components {
          /* The Now chip is a sibling portal. Keep its space clear during feedback exits too. */
          body > div:has(> button:is([aria-label="Jump to now"], [aria-label="الانتقال إلى الآن"])) {
            transition: opacity 150ms ease-out;
          }
          :is(html[style*="--dr-alert-h:"] body, body:has([data-dr-toast], #dr-undo-dock:not(:empty):not([inert])))
            > div:has(> button:is([aria-label="Jump to now"], [aria-label="الانتقال إلى الآن"])) {
            opacity: 0;
            visibility: hidden;
          }
          @media (prefers-reduced-motion: reduce) {
            body > div:has(> button:is([aria-label="Jump to now"], [aria-label="الانتقال إلى الآن"])) {
              transition: none;
            }
          }
        }
      `}</style>
      <AnimatePresence mode="wait">
        {props.message && <ToastContent key={props.message} {...props} />}
      </AnimatePresence>
    </>,
    document.body,
  );
}
