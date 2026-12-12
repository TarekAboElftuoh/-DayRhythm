import React, { useId, useState } from 'react';
import { AnimatePresence, m } from 'framer-motion';
import type { AppLanguage } from '../../types/dayrhythm';
import type { DayTimelineUnplacedItem } from '../../engines/lifeRhythmEngine';
import { useDayTaskStore } from '../tasks/DayTaskStoreContext';
import { UnplacedCaptureBar } from './UnplacedCaptureBar';
import { UnplacedRow } from './UnplacedRow';
import { UnplacedTraySummary } from './UnplacedTraySummary';
import { SPRING_SNAPPY } from './types';

export const UnplacedTray: React.FC<{
  unplacedBlocks: DayTimelineUnplacedItem[];
  placeableCount?: number;
  language: AppLanguage;
  todayIso: string;
  captureTodayIso?: string;
  hideCapture?: boolean;
  isSyncingAutoPlace: boolean;
  draggingItemId?: string | null;
  onStartItemDrag?: (item: DayTimelineUnplacedItem, e: React.PointerEvent<HTMLElement>) => void;
  onOpenAutoPlaceSheet?: () => void;
  onAutoPlaceItem: (item: DayTimelineUnplacedItem) => void;
  onEditItem: (item: DayTimelineUnplacedItem) => void;
  onCancelItem: (item: DayTimelineUnplacedItem) => void;
  onPostponeItem: (item: DayTimelineUnplacedItem, targetIso: string) => void;
}> = ({
  unplacedBlocks, placeableCount = 0, language, todayIso, captureTodayIso, hideCapture = false, isSyncingAutoPlace, draggingItemId = null,
  onStartItemDrag, onOpenAutoPlaceSheet, onAutoPlaceItem, onEditItem, onCancelItem, onPostponeItem,
}) => {
  const [expanded, setExpanded] = useState(false);
  const listId = useId();
  const taskStore = useDayTaskStore();
  const canCapture = !hideCapture && Boolean(taskStore?.upsert);
  const hasItems = unplacedBlocks.length > 0;

  return (
    <AnimatePresence initial={false}>
      {(hasItems || canCapture) && (
        <m.section
          initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }}
          transition={SPRING_SNAPPY} aria-label="عناصر تحتاج توظيف"
          className={hasItems
            ? 'glass-card rounded-2xl border border-amber-400/25 p-3 sm:p-4'
            : 'glass-card rounded-2xl border border-[var(--border-subtle)] p-2.5 sm:p-3'}
        >
          {hasItems && (
            <UnplacedTraySummary
              totalCount={unplacedBlocks.length} placeableCount={placeableCount}
              expanded={expanded} listId={listId} onToggle={() => setExpanded((value) => !value)}
              onOpenAutoPlaceSheet={onOpenAutoPlaceSheet} isSyncingAutoPlace={isSyncingAutoPlace}
            />
          )}
          {canCapture && taskStore?.upsert && (
            <UnplacedCaptureBar
              baseTodayIso={captureTodayIso ?? todayIso}
              defaultDateIso={todayIso}
              compact={!hasItems}
              onCapture={taskStore.upsert}
            />
          )}
          {hasItems && (
            <div id={listId} hidden={!expanded}>
              {expanded && (
                <>
                  <p className="mt-2 text-xs text-[var(--text-muted)]">
                    {onStartItemDrag ? 'اسحب للشبكة مباشرة أو اختر إجراءً لكل عنصر.' : 'اختر إجراءً لكل عنصر.'}
                  </p>
                  <div className="divide-y divide-[var(--border-subtle)]">
                    {unplacedBlocks.map((item) => (
                      <UnplacedRow
                        key={item.id} item={item} language={language} todayIso={todayIso}
                        isSyncingAutoPlace={isSyncingAutoPlace} isDragging={draggingItemId === item.id}
                        onStartItemDrag={onStartItemDrag} onAutoPlaceItem={onAutoPlaceItem}
                        onEditItem={onEditItem} onCancelItem={onCancelItem} onPostponeItem={onPostponeItem}
                      />
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </m.section>
      )}
    </AnimatePresence>
  );
};
