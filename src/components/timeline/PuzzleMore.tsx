import React, { useContext, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, m } from 'framer-motion';
import type { AppLanguage } from '../../types/dayrhythm';
import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { formatMinutes12h } from '../../engines/prayerEngine';
import { useBackPressHandler } from '../../utils/useBackPressHandler';
import { FluentEmoji } from '../FluentEmoji';
import { ModalCloseButton } from '../ui/ModalCloseButton';
import { SCRUB_SPRING } from '../ui/scrub/tokens';
import { sheetBackdrop, sheetPanel, sheetTitle } from '../ui/sheetTokens';
import { TimeText } from '../ui/TimeText';
import { ownEmoji } from './kindMark';
import { MedDoseSheetContext } from './MedDoseButtons';
import { rowBox, SeamEdge } from './PuzzlePieces';
import type { MoreView } from './usePuzzleLayout';
import { useSheetSweep } from './useSheetSweep';

/** "+N": the last piece of a row with more items than it can show. A tap lists the rest. */
export const PuzzleMore: React.FC<{
  groups: readonly MoreView[];
  language: AppLanguage;
  onSelect?: (item: DayTimelinePlacedItem) => void;
}> = ({ groups, language, onSelect }) => {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const openDoses = useContext(MedDoseSheetContext);
  const group = groups.find((g) => g.key === openKey);
  const close = () => setOpenKey(null);
  const panelRef = useSheetSweep(Boolean(group));
  useBackPressHandler(Boolean(group), close, 'sheet');
  const ar = language === 'ar';

  return (
    <>
      {groups.map((g) => (
        <button
          key={g.key} type="button" aria-haspopup="dialog" onClick={() => setOpenKey(g.key)}
          aria-label={ar ? `${g.items.length} عناصر أخرى في نفس الوقت` : `${g.items.length} more at this time`}
          style={{ top: `${g.topPx}px`, height: `${g.heightPx}px`, ...rowBox({ rightPct: g.rightPct, widthPct: g.widthPct, last: true, index: 2 }) }}
          className="dr-fill-system dr-press absolute flex cursor-pointer items-center justify-center rounded-xl border border-[var(--piece-line)] text-[13px] font-semibold text-[var(--dr-ink-on-wash)] after:absolute after:inset-x-0 after:top-1/2 after:h-11 after:-translate-y-1/2 after:content-['']"
        >
          <SeamEdge seam={g.seam} heightPx={g.heightPx} />
          <bdi dir="ltr" className="relative">+{g.items.length}</bdi>
        </button>
      ))}
      {typeof document !== 'undefined' && createPortal(
        <AnimatePresence>
          {group && (
            <m.div
              dir={ar ? 'rtl' : 'ltr'} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}
              className={sheetBackdrop} onClick={(e) => { if (e.target === e.currentTarget) close(); }}
              onKeyDown={(e) => { if (e.key === 'Escape') close(); }}
            >
              <m.div
                ref={panelRef} data-sweep-scope="modal" role="dialog" aria-modal="true" aria-labelledby="puzzle-more-title"
                initial={{ y: 36, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 28, opacity: 0 }} transition={SCRUB_SPRING}
                className={sheetPanel}
              >
                <header className="flex shrink-0 items-center justify-between gap-3 border-b border-hairline px-5 py-3">
                  <h2 id="puzzle-more-title" className={sheetTitle}>{ar ? 'في نفس الوقت' : 'At the same time'}</h2>
                  <ModalCloseButton onClose={close} />
                </header>
                <ul className="min-h-0 overflow-y-auto px-3 py-2">
                  {group.items.map(({ key, active, system }) => {
                    const item = active ?? system;
                    if (!item) return null;
                    const act = active && onSelect ? () => onSelect(active) : system?.med && openDoses ? () => openDoses(system.id) : undefined;
                    return (
                      <li key={key}>
                        <button
                          type="button" disabled={!act} onClick={() => { close(); act?.(); }}
                          className="dr-press flex min-h-12 w-full items-center gap-3 rounded-xl px-2 text-start enabled:cursor-pointer enabled:hover:bg-[var(--border-locked)]"
                        >
                          {ownEmoji(item.emoji) && <FluentEmoji emoji={item.emoji} size={18} className="shrink-0" />}
                          <bdi dir="auto" className="min-w-0 flex-1 text-[15px] font-semibold text-ink [overflow-wrap:anywhere]">{item.title}</bdi>
                          <span className="shrink-0 font-mono-tabular text-[13px] text-[var(--text-muted)]"><TimeText value={formatMinutes12h(item.startMin, language)} /></span>
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </m.div>
            </m.div>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </>
  );
};
