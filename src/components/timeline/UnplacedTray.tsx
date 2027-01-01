import React, { useId, useState } from 'react';
import { glassSurface } from '../ui/sheetTokens';
import { AnimatePresence, m } from 'framer-motion';
import type { AppLanguage } from '../../types/dayrhythm';
import type { DayTimelineUnplacedItem } from '../../engines/lifeRhythmEngine';
import { UnplacedRow } from './UnplacedRow';
import { Reveal } from '../ui/Reveal';
import { NoSuggestedTimeNote, UnplacedTraySummary } from './UnplacedTraySummary';
import { SPRING_SNAPPY } from './types';

export const UnplacedTray: React.FC<{
  unplacedBlocks: DayTimelineUnplacedItem[];
  placeableCount?: number;
  /** Rows with no free slot to suggest. Google meetings have one but are placed by hand. */
  noTimeCount?: number;
  language: AppLanguage;
  todayIso: string;
  isSyncingAutoPlace: boolean;
  draggingItemId?: string | null;
  onStartItemDrag?: (item: DayTimelineUnplacedItem, e: React.PointerEvent<HTMLElement>) => void;
  onOpenAutoPlaceSheet?: () => void;
  onAutoPlaceItem: (item: DayTimelineUnplacedItem) => void;
  onEditItem: (item: DayTimelineUnplacedItem) => void;
  onCancelItem: (item: DayTimelineUnplacedItem) => void;
  onPostponeItem: (item: DayTimelineUnplacedItem, targetIso: string) => void;
}> = ({
  unplacedBlocks, placeableCount = 0, noTimeCount = 0, language, todayIso, isSyncingAutoPlace, draggingItemId = null,
  onStartItemDrag, onOpenAutoPlaceSheet, onAutoPlaceItem, onEditItem, onCancelItem, onPostponeItem,
}) => {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();

  return (
    <AnimatePresence initial={false}>
      {unplacedBlocks.length > 0 && (
        <m.section
          initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
          transition={SPRING_SNAPPY} aria-label="عناصر غير مجدولة"
          className={`rounded-2xl border p-1 ps-3 ${glassSurface}`}
        >
          <UnplacedTraySummary
            totalCount={unplacedBlocks.length} placeableCount={placeableCount}
            expanded={expanded} listId={listId} onToggle={() => setExpanded((value) => !value)}
            onOpenAutoPlaceSheet={onOpenAutoPlaceSheet} isSyncingAutoPlace={isSyncingAutoPlace}
          />
          <div id={listId}>
            <Reveal show={expanded}>
                <p className="mt-1 dr-phone-meta text-xs text-[var(--text-muted)]">
                  {onStartItemDrag ? 'اسحب العنصر إلى الجدول أو اختر إجراءً' : 'اختر إجراءً لكل عنصر'}
                </p>
                <div className="divide-y divide-hairline pe-2">
                  {unplacedBlocks.map((item) => (
                    <UnplacedRow
                      key={item.id} item={item} language={language} todayIso={todayIso}
                      isSyncingAutoPlace={isSyncingAutoPlace} isDragging={draggingItemId === item.id}
                      onStartItemDrag={onStartItemDrag} onAutoPlaceItem={onAutoPlaceItem}
                      onEditItem={onEditItem} onCancelItem={onCancelItem} onPostponeItem={onPostponeItem}
                    />
                  ))}
                </div>
                <NoSuggestedTimeNote count={noTimeCount} />
            </Reveal>
          </div>
        </m.section>
      )}
    </AnimatePresence>
  );
};
