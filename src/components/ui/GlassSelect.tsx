import { useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import { ChevronDown } from 'lucide-react';
import { Drawer } from 'vaul';
import { useIsMobileViewport } from '../../hooks/useIsMobileViewport';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { GlassButton } from './GlassButton';
import { GlassSelectList, type GlassSelectListProps } from './GlassSelectList';
import { MODAL_ENTER, MODAL_EXIT } from './modalMotion';
import { useAnchoredPopover } from './useAnchoredPopover';

export interface GlassSelectProps<T extends string>
  extends Pick<GlassSelectListProps<T>, 'value' | 'options' | 'label'> {
  onChange: (id: T) => void;
  disabled?: boolean;
  className?: string;
  /** Lay a long list out in two columns on desktop, so no choice hides below the popover's edge. */
  desktopTwoColumns?: boolean;
}

const stop = (event: { stopPropagation: () => void }) => event.stopPropagation();

/** Listbox picker: anchored popover on desktop, nested bottom sheet on phones. */
export function GlassSelect<T extends string>({
  value, options, onChange, label, disabled, className = '', desktopTwoColumns = false,
}: GlassSelectProps<T>) {
  const isMobile = useIsMobileViewport();
  const [open, setOpen] = useState(false);
  const [mounted, setMounted] = useState(false);
  if (open && !mounted) setMounted(true);
  const { anchorRef, panelRef } = useAnchoredPopover(mounted && !isMobile);
  const current = options.find((option) => option.id === value)?.label ?? '';
  const focusTrigger = () => anchorRef.current?.focus({ preventScroll: true });
  const close = () => { setOpen(false); focusTrigger(); };
  // Default 'modal' priority: the newest entry wins over the Settings sheet behind it.
  useBackPressHandler(open, close);

  const list = (
    <GlassSelectList
      label={label}
      value={value}
      options={options}
      twoColumns={desktopTwoColumns && !isMobile}
      onClose={close}
      onSelect={(id) => { close(); if (id !== value) onChange(id); }}
    />
  );

  return (
    <>
      <GlassButton
        ref={anchorRef}
        disabled={disabled}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`${label}: ${current}`}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(event) => {
          // Focus reaches the list one frame after opening; until then Escape must not close the sheet behind.
          if (!open || event.key !== 'Escape') return;
          event.preventDefault();
          event.stopPropagation();
          close();
        }}
        className={`justify-between! text-ink! ${className}`.trim()}
      >
        <span className="min-w-0 truncate">{current}</span>
        <ChevronDown
          className={`size-4 shrink-0 transition-transform duration-150 ${open ? 'rotate-180' : ''}`}
          strokeWidth={1.75}
          aria-hidden="true"
        />
      </GlassButton>

      {isMobile ? (
        <Drawer.Root open={open} onOpenChange={setOpen} direction="bottom">
          <Drawer.Portal>
            <Drawer.Overlay className="fixed inset-0 z-[64] bg-[var(--backdrop-scrim)]" />
            {/* Pointer events stop here, so an outer drawer never drags along. */}
            <Drawer.Content
              dir="rtl"
              aria-describedby={undefined}
              onPointerDown={stop}
              onPointerMove={stop}
              onPointerUp={stop}
              onCloseAutoFocus={(e) => { e.preventDefault(); focusTrigger(); }}
              className="pointer-events-auto fixed inset-x-2 bottom-[calc(8px+env(safe-area-inset-bottom)+var(--dr-alert-space,0px))] z-[65] flex max-h-[70dvh] flex-col rounded-[28px] border border-hairline bg-[var(--dr-modal-surface)] px-5 pb-3 text-ink outline-none"
            >
              <div className="flex shrink-0 justify-center pb-1 pt-2.5">
                <Drawer.Handle className="h-1 w-9 rounded-full bg-[var(--text-muted)]/40" />
              </div>
              <Drawer.Title className="shrink-0 py-2 dr-phone-title text-sm font-bold">{label}</Drawer.Title>
              <div className="min-h-0 overflow-y-auto overscroll-contain">{list}</div>
            </Drawer.Content>
          </Drawer.Portal>
        </Drawer.Root>
      ) : typeof document !== 'undefined' && createPortal(
        <>
          {open && <div aria-hidden="true" className="fixed inset-0 z-[64]" onClick={close} />}
          <AnimatePresence onExitComplete={() => { if (!open) setMounted(false); }}>
            {open && (
              <div key="select-popover" ref={panelRef} className={`fixed z-[65] ${desktopTwoColumns ? 'w-80' : 'min-w-44 max-w-72'}`}>
                <m.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1, transition: MODAL_ENTER }}
                  exit={{ opacity: 0, transition: MODAL_EXIT }}
                  className="glass-elevated max-h-72 overflow-y-auto overscroll-contain rounded-xl border p-1 text-ink"
                >
                  {list}
                </m.div>
              </div>
            )}
          </AnimatePresence>
        </>,
        document.body,
      )}
    </>
  );
}
