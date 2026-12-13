import React, { useEffect, useRef, useSyncExternalStore } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { Undo2 } from 'lucide-react';
import { FluentEmoji } from '../FluentEmoji';
import { clearUndoOffer, readUndoOffer, subscribeUndoOffer } from './undoStore';

const UNDO_MS = 8000;
const DOCK_ID = 'dr-undo-dock';
// Above the bottom nav, and above a live alert on phones (--dr-alert-space is 0 on desktop).
const DOCK_CLASS =
  'pointer-events-none fixed inset-x-7 z-[60] flex flex-col items-center gap-2 bottom-[calc(4.75rem+env(safe-area-inset-bottom)+var(--dr-alert-space,0px))] md:bottom-[calc(24px+var(--dr-alert-h,0px))]';

function getDock(): HTMLElement {
  let dock = document.getElementById(DOCK_ID);
  if (!dock) {
    dock = document.createElement('div');
    dock.id = DOCK_ID;
    dock.className = DOCK_CLASS;
    document.body.append(dock);
  }
  return dock;
}

/** Compact "deleted · undo" pill. A new `id` restarts the 8s window; `null` hides it. */
export const UndoPill: React.FC<{
  id: string | null;
  label: string;
  emoji?: string;
  onUndo: () => void;
  onExpire?: () => void;
}> = ({ id, label, emoji, onUndo, onExpire }) => {
  const expire = useRef(onExpire);
  expire.current = onExpire;
  useEffect(() => {
    if (!id) return undefined;
    const dock = getDock();
    let remaining = UNDO_MS;
    let started = 0;
    let timer: number | undefined;
    const sync = () => {
      const blocked = Boolean(document.querySelector('[aria-modal="true"], [role="dialog"][data-state="open"]'));
      dock.style.display = blocked ? 'none' : '';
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
    };
  }, [id]);

  if (typeof document === 'undefined') return null;
  return createPortal(
    <AnimatePresence>
      {id && (
        <m.button
          key={id} type="button" dir="rtl" onClick={onUndo}
          initial={{ y: 24, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 24, opacity: 0 }}
          transition={{ type: 'spring', stiffness: 460, damping: 36 }}
          className="dr-press glass-elevated pointer-events-auto flex h-11 max-w-full cursor-pointer items-center gap-2 rounded-full border border-hairline px-4 text-xs font-medium text-ink"
        >
          {emoji && <FluentEmoji emoji={emoji} size={16} className="shrink-0" />}
          <span className="min-w-0 truncate">{label}</span>
          <span className="flex shrink-0 items-center gap-1 font-bold text-[var(--dr-aqua)]">
            <Undo2 strokeWidth={1.75} className="h-4 w-4" aria-hidden="true" />تراجع
          </span>
        </m.button>
      )}
    </AnimatePresence>,
    getDock(),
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
