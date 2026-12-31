import React, { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m, useDragControls, useReducedMotion } from 'framer-motion';
import { Undo2 } from 'lucide-react';
import { FluentEmoji } from '../FluentEmoji';
import { clearUndoOffer, readUndoOffer, subscribeUndoOffer } from './undoStore';
import { shouldDismiss } from './swipeDismiss';
import { canStartHorizontalGesture } from '../../utils/edgeGuard';
import { tr } from '../../engines/i18nLive';

const UNDO_MS = 8000;
const DOCK_ID = 'dr-undo-dock';
// Both portals move together when the alert stack changes height.
export const feedbackPosition = [
  'pointer-events-none fixed inset-x-[28px] bottom-[max(calc(4.75rem+env(safe-area-inset-bottom)),calc(var(--dr-ime-bottom,0px)+8px))] md:bottom-6',
  'translate-y-[calc(0px-var(--dr-alert-h,0px)-var(--undo-offset,0px))]',
  'transition-[translate,opacity] duration-150 ease-out motion-reduce:transition-none',
].join(' ');
const DOCK_CLASS = feedbackPosition + ' z-[49] flex flex-col items-center gap-2';

export function getUndoDock(): HTMLElement {
  let dock = document.getElementById(DOCK_ID);
  if (!dock) {
    dock = document.createElement('div');
    dock.id = DOCK_ID;
    dock.className = DOCK_CLASS;
    document.body.append(dock);
  }
  return dock;
}

/** Compact "deleted · undo" pill. A new `id` restarts the 8s window; `null` or a swipe hides it. */
export const UndoPill: React.FC<{
  id: string | null;
  label: React.ReactNode;
  emoji?: string;
  onUndo: () => void;
  onExpire?: () => void;
}> = ({ id, label, emoji, onUndo, onExpire }) => {
  const reduced = useReducedMotion();
  const dragControls = useDragControls();
  const expire = useRef(onExpire);
  expire.current = onExpire;
  // Local: the shake-undo caller has no onExpire to clear its own id.
  const [dismissedId, setDismissedId] = useState<string | null>(null);
  if (dismissedId !== null && id !== dismissedId) setDismissedId(null);
  const visibleId = id !== dismissedId ? id : null;
  // A swipe must never count as the tap that undoes.
  const draggingRef = useRef(false);
  const suppressTapUntilRef = useRef(0);
  useLayoutEffect(() => {
    if (!visibleId) return undefined;
    const dock = getUndoDock();
    let remaining = UNDO_MS;
    let started = 0;
    let timer: number | undefined;
    const sync = () => {
      const blocked = Boolean(document.querySelector('[aria-modal="true"], [role="dialog"][data-state="open"]'));
      dock.inert = blocked;
      dock.style.opacity = blocked ? '0' : '1';
      if (blocked && timer !== undefined) {
        remaining -= performance.now() - started;
        window.clearTimeout(timer);
        timer = undefined;
      } else if (!blocked && timer === undefined) {
        started = performance.now();
        timer = window.setTimeout(() => expire.current?.(), remaining);
      }
    };
    const observer = new MutationObserver(sync);
    observer.observe(document.body, { subtree: true, childList: true, attributeFilter: ['aria-modal', 'data-state'] });
    sync();
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
      dock.inert = false;
      dock.style.opacity = '1';
    };
  }, [visibleId]);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence mode="wait">
      {visibleId && (
        <m.button
          key={visibleId} type="button" dir={tr('rtl', 'ltr')}
          onClick={() => {
            if (draggingRef.current || performance.now() < suppressTapUntilRef.current) return;
            onUndo();
          }}
          drag="x" dragListener={false} dragControls={dragControls} dragSnapToOrigin style={{ touchAction: 'pan-y' }}
          onPointerDown={(e) => { if (canStartHorizontalGesture(e)) dragControls.start(e); }}
          onDragStart={() => { draggingRef.current = true; }}
          onDragEnd={(_, info) => {
            draggingRef.current = false;
            suppressTapUntilRef.current = performance.now() + 350;
            if (!shouldDismiss(info.offset.x, info.velocity.x)) return;
            setDismissedId(visibleId);
            expire.current?.();
          }}
          initial={{ y: reduced ? 0 : 12, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: reduced ? 0 : 12, opacity: 0 }}
          transition={reduced ? { duration: 0 } : { type: 'spring', stiffness: 460, damping: 36 }}
          className="dr-press glass-elevated pointer-events-auto flex h-11 max-w-full cursor-pointer items-center gap-2 rounded-full border border-hairline px-4 text-xs font-medium text-ink"
        >
          {emoji && <FluentEmoji emoji={emoji} size={16} className="shrink-0" />}
          <bdi dir={tr('rtl', 'ltr')} className="min-w-0 truncate">{label}</bdi>
          <span className="flex shrink-0 items-center gap-1 font-bold text-[var(--dr-aqua)]">
            <Undo2 strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />{tr('تراجع', 'Undo')}
          </span>
        </m.button>
      )}
    </AnimatePresence>,
    getUndoDock(),
  );
};

/** Renders whatever `offerUndo` last published. Mounted once. */
export const UndoHost: React.FC = () => {
  const offer = useSyncExternalStore(subscribeUndoOffer, readUndoOffer, () => null);
  return (
    <UndoPill
      id={offer?.id ?? null}
      label={offer?.label ?? ''}
      emoji={offer?.emoji}
      onUndo={() => { offer?.onUndo(); clearUndoOffer(); }}
      onExpire={clearUndoOffer}
    />
  );
};
