import React, { useLayoutEffect, useRef, useState } from 'react';
import { feedbackPosition, getUndoDock } from './UndoPill';
import { createPortal } from 'react-dom';
import { AnimatePresence, m, useDragControls, useReducedMotion } from 'framer-motion';
import { shouldDismiss } from './swipeDismiss';
import { canStartHorizontalGesture } from '../../utils/edgeGuard';
import { CircleCheck, TriangleAlert, CircleX, Info } from 'lucide-react';

export type ToastTone = 'success' | 'error' | 'warning' | 'info';

const TONE: Record<ToastTone, { Icon: typeof Info; iconClass: string }> = {
  success: { Icon: CircleCheck, iconClass: 'text-[var(--dr-success)]' },
  error: { Icon: CircleX, iconClass: 'text-[var(--dr-danger)]' },
  warning: { Icon: TriangleAlert, iconClass: 'text-[var(--dr-warning)]' },
  info: { Icon: Info, iconClass: 'text-[var(--dr-aqua)]' },
};

const MODAL_SELECTOR = '[aria-modal="true"], [role="dialog"][data-state="open"]';
const TOP_TOAST_POSITION = [
  'pointer-events-none fixed inset-x-[28px] top-[max(12px,calc(env(safe-area-inset-top)+8px))]',
  'transition-[translate,opacity] duration-150 ease-out motion-reduce:transition-none',
].join(' ');

export interface ToastPlacement {
  dockTop: boolean;
  bottomOffsetPx: number;
}

/**
 * Keeps toasts off active sheets (such as the timeline medication dose sheet) by docking
 * at the top safe edge, and lifts them above the Assistant composer when no sheet is open.
 */
export function computeToastPlacement(doc: Document, win: { innerHeight: number; innerWidth: number }): ToastPlacement {
  if (doc.querySelector(MODAL_SELECTOR)) return { dockTop: true, bottomOffsetPx: 0 };
  const dock = getUndoDock();
  const undoHeight = dock.inert ? 0 : dock.offsetHeight;
  let composerLift = 0;
  const activeChat = doc.querySelector('[data-gemini-active="true"]');
  const composer = activeChat?.querySelector('form');
  if (composer) {
    const rect = composer.getBoundingClientRect();
    if (rect.height > 0) {
      const baseBottom = win.innerWidth >= 768 ? 24 : 76;
      composerLift = Math.max(0, Math.round(win.innerHeight - rect.top + 8 - baseBottom));
    }
  }
  return { dockTop: false, bottomOffsetPx: composerLift + (undoHeight ? undoHeight + 8 : 0) };
}

type ToastProps = { message: string; tone?: ToastTone; onDismiss?: () => void };

function ToastContent({ message, tone = 'info', onDismiss }: ToastProps) {
  const toastRef = useRef<HTMLDivElement>(null);
  const { Icon, iconClass } = TONE[tone];
  const reduced = !!useReducedMotion();
  const dragControls = useDragControls();
  const [dockTop, setDockTop] = useState(() =>
    typeof document !== 'undefined' && Boolean(document.querySelector(MODAL_SELECTOR)),
  );

  useLayoutEffect(() => {
    const toast = toastRef.current;
    if (!toast) return;

    const dock = getUndoDock();
    const sync = () => {
      const next = computeToastPlacement(document, window);
      setDockTop(next.dockTop);
      toast.style.setProperty('--undo-offset', next.bottomOffsetPx ? `${next.bottomOffsetPx}px` : '0px');
    };
    sync();
    const resize = new ResizeObserver(sync);
    resize.observe(dock);
    const composer = document.querySelector('[data-gemini-active="true"] form');
    if (composer) resize.observe(composer);
    const changes = new MutationObserver(sync);
    changes.observe(document.body, {
      subtree: true, childList: true, attributeFilter: ['inert', 'aria-modal', 'data-state', 'data-gemini-active'],
    });
    window.addEventListener('resize', sync);
    return () => {
      window.removeEventListener('resize', sync);
      changes.disconnect();
      resize.disconnect();
    };
  }, []);

  const enterY = reduced ? 0 : dockTop ? -12 : 12;

  return (
    <div
      ref={toastRef}
      role="status"
      data-dr-toast=""
      data-toast-dock={dockTop ? 'top' : 'bottom'}
      className={`${dockTop ? TOP_TOAST_POSITION : feedbackPosition} z-[320] mx-auto w-fit max-w-[min(32rem,calc(100%-56px))]`}
    >
      {/* Only the card takes pointers; the positioned shell lets taps through. */}
      <m.div
        drag={onDismiss ? 'x' : false}
        dragListener={false}
        dragControls={dragControls}
        dragSnapToOrigin
        onPointerDown={(e) => {
          if (onDismiss && canStartHorizontalGesture(e)) dragControls.start(e);
        }}
        onDragEnd={(_, info) => {
          if (shouldDismiss(info.offset.x, info.velocity.x)) onDismiss?.();
        }}
        style={{ touchAction: 'pan-y' }}
        initial={{ y: enterY, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        exit={{ y: enterY, opacity: 0 }}
        transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 36 }}
        className={`flex min-h-[44px] items-center gap-2 rounded-xl border border-hairline bg-[var(--dr-modal-surface)] px-4 py-3 text-[13px] font-medium text-ink ${onDismiss ? 'pointer-events-auto' : ''}`}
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
