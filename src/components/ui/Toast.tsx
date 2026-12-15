import React, { useLayoutEffect, useRef } from 'react';
import { observeViewportRect } from './useAnchoredPopover';
import { createPortal } from 'react-dom';
import { AnimatePresence, m, useReducedMotion } from 'framer-motion';
import { shouldDismiss } from './swipeDismiss';
import { CheckCircle2, AlertTriangle, XCircle, Info } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

const TONE: Record<ToastTone, { Icon: typeof Info; iconClass: string }> = {
  success: { Icon: CheckCircle2, iconClass: 'text-[var(--dr-success)]' },
  error: { Icon: XCircle, iconClass: 'text-[var(--dr-danger)]' },
  warning: { Icon: AlertTriangle, iconClass: 'text-[var(--dr-warning)]' },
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

    let banner: Element | null = null;
    let stop: (() => void) | undefined;
    const position = (bottom: number) => {
      toast.style.top = bottom > 0
        ? `max(calc(env(safe-area-inset-top) + 4rem), ${bottom + 8}px)`
        : '';
    };
    const findBanner = () => {
      const next = document.querySelector('[data-update-banner]');
      if (next === banner) return;
      stop?.();
      banner = next;
      if (banner) stop = observeViewportRect(banner, (rect) => position(rect.bottom));
      else position(0);
    };

    findBanner();
    const changes = typeof MutationObserver === 'undefined' ? null : new MutationObserver(findBanner);
    changes?.observe(document.body, {
      childList: true,
      subtree: true,
      attributeFilter: ['data-update-banner'],
    });
    return () => {
      changes?.disconnect();
      stop?.();
    };
  }, []);

  return (
    <div
      ref={toastRef}
      role="status"
      className="pointer-events-none fixed z-[45] inset-x-7 top-[calc(env(safe-area-inset-top)+4rem)] mx-auto w-fit max-w-[min(32rem,calc(100%-3.5rem))]"
    >
      {/* Only the card takes pointers; the positioned shell lets taps through. */}
      <m.div
        key={message}
        drag={onDismiss ? 'x' : false}
        dragSnapToOrigin
        onDragEnd={(_, info) => {
          if (shouldDismiss(info.offset.x, info.velocity.x)) onDismiss?.();
        }}
        style={{ touchAction: 'pan-y' }}
        initial={reduced ? { opacity: 0 } : { y: -16, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={reduced ? { opacity: 0 } : { y: -16, opacity: 0 }}
        transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 36 }}
        className={`flex items-center gap-2 rounded-xl border border-hairline bg-[var(--dr-modal-surface)] px-4 py-3 text-[13px] font-medium text-ink ${onDismiss ? 'pointer-events-auto' : ''}`}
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
    <AnimatePresence>{props.message && <ToastContent key="toast" {...props} />}</AnimatePresence>,
    document.body,
  );
}
