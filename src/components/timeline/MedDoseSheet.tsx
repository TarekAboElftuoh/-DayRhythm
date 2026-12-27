import { useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import type { AppLanguage } from '../../types/dayrhythm';
import type { DayTimelineLockedBlock } from '../../engines/lifeRhythmEngine';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { FluentEmoji } from '../FluentEmoji';
import { ModalCloseButton } from '../ui/ModalCloseButton';
import { useModalMotion } from '../ui/modalMotion';
import { sheetBackdrop, sheetPanel, sheetTitle } from '../ui/sheetTokens';
import { TimeText } from '../ui/TimeText';
import { MedDoseButtons } from './MedDoseButtons';
import { useSheetSweep } from './useSheetSweep';

/** Pills this close share the crowded spot, so the sheet lists them together. */
const NEARBY_MIN = 30;

/** The tapped medication and its close neighbours. Read from the live day, so a logged dose shows at once. */
export function nearbyMedBlocks(blocks: readonly DayTimelineLockedBlock[], openId: string | null): DayTimelineLockedBlock[] {
  const tapped = blocks.find((b) => b.id === openId && b.med);
  if (!tapped) return [];
  return blocks
    .filter((b) => b.med && Math.abs(b.startMin - tapped.startMin) <= NEARBY_MIN)
    .sort((a, b) => a.startMin - b.startMin);
}

interface Props {
  blocks: readonly DayTimelineLockedBlock[];
  openId: string | null;
  language: AppLanguage;
  onClose: () => void;
}

/** Logs doses from the grid with full names and 44px buttons. Lives outside the pills: a logged pill may leave the grid. */
export function MedDoseSheet({ blocks, openId, language, onClose }: Props) {
  const meds = nearbyMedBlocks(blocks, openId);
  const open = meds.length > 0;
  const motion = useModalMotion();
  const panelRef = useSheetSweep(open);
  const pressOnScrim = useRef(false);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useBackPressHandler(open, onClose, 'sheet');

  useEffect(() => {
    if (!open) return undefined;
    const origin = document.activeElement;
    panelRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onCloseRef.current(); };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
      if (origin instanceof HTMLElement && origin.isConnected) origin.focus({ preventScroll: true });
    };
  }, [open, panelRef]);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <AnimatePresence>
      {open && (
        <m.div
          key="med-doses" dir="rtl" {...motion.backdrop} className={sheetBackdrop}
          onPointerDown={(e) => { pressOnScrim.current = e.target === e.currentTarget; }}
          onClick={(e) => { if (pressOnScrim.current && e.target === e.currentTarget) onClose(); }}
        >
          <m.div
            ref={panelRef} data-sweep-scope="modal" tabIndex={-1} role="dialog" aria-modal="true"
            aria-labelledby="med-doses-title" {...motion.sheet} className={`${sheetPanel} outline-none`}
          >
            <header className="flex shrink-0 items-center justify-between gap-3 border-b border-hairline px-5 py-2">
              <h2 id="med-doses-title" className={sheetTitle}>تسجيل الجرعات</h2>
              <ModalCloseButton onClose={onClose} />
            </header>
            <ul className="min-h-0 flex-1 divide-y divide-hairline overflow-y-auto overscroll-contain px-5 py-2">
              {meds.map((blk) => blk.med && (
                <li key={blk.id} className="flex items-center gap-2.5 py-2">
                  <FluentEmoji emoji={blk.emoji} size={18} className="shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="dr-phone-body text-sm font-semibold text-ink [overflow-wrap:anywhere]"><bdi>{blk.titleAr}</bdi></div>
                    <div className="dr-phone-meta flex flex-wrap gap-x-2 text-xs text-[var(--text-muted)]">
                      <TimeText value={formatMinutes12h(blk.startMin, language)} />
                      {blk.subtitleAr && <span>{blk.subtitleAr}</span>}
                    </div>
                  </div>
                  <MedDoseButtons med={blk.med} title={blk.titleAr} />
                </li>
              ))}
            </ul>
          </m.div>
        </m.div>
      )}
    </AnimatePresence>,
    document.body,
  );
}
