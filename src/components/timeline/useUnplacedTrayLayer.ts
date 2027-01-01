/** تحتاج توظيف tray wiring shared by today's and tomorrow's timelines: drag-to-grid, auto-place, postpone, edit, cancel. */
import type React from 'react';
import { useMemo, useRef } from 'react';
import type { AppLanguage } from '../../types/dayrhythm';
import type { DayTimelineModel, DayTimelinePlacedItem, DayTimelineUnplacedItem } from '../../engines/lifeRhythmEngine';
import { snapTo5 } from '../../engines/rhythm/habitMovePatch';
import { isGoogleMeeting } from '../../engines/rhythm/distributeOrder';
import { mergedFlexiblePartners } from '../../engines/rhythm/gridWalls';
import type { TimeGridHandle } from './TimeGrid';
import { toPlacedFromUnplaced } from './types';
import type { UnplacedTray } from './UnplacedTray';
import { useUnplacedGridDrag } from './useTimeGridKeyboard';

type CommitSlot = (item: DayTimelinePlacedItem, next: { startMin: number; durationMin: number; scope: 'today' }) => Promise<void> | void;

export interface UnplacedTrayLayerInput {
  model: DayTimelineModel;
  language: AppLanguage;
  /** Day the tray belongs to (YYYY-MM-DD). */
  dateIso: string;
  nowMinutes: number;
  isSyncingAutoPlace: boolean;
  /** Dragging a row onto the grid is only offered while the grid is shown. */
  gridMode: boolean;
  commit: CommitSlot;
  onConfirmAutoPlace: (items: DayTimelineUnplacedItem[]) => Promise<void> | void;
  onPostponeUnplaced?: (item: DayTimelineUnplacedItem, targetIso: string) => Promise<void> | void;
  onOpenAutoPlaceSheet?: () => void;
  onEditItem: (item: DayTimelinePlacedItem) => void;
  /** "إلغاء" confirmed on a row; receives the row shaped as a placed item. */
  onCancelItem: (placed: DayTimelinePlacedItem, item: DayTimelineUnplacedItem) => void;
  /** Runs before a dropped row is committed (undo bookkeeping). */
  onDropped?: (placed: DayTimelinePlacedItem) => void;
}

export interface ExternalGridDrag {
  item: DayTimelineUnplacedItem;
  clientX: number;
  clientY: number;
}

export function useUnplacedTrayLayer(p: UnplacedTrayLayerInput) {
  const gridHandleRef = useRef<TimeGridHandle | null>(null);
  const { unplacedDrag, startUnplacedDrag } = useUnplacedGridDrag(gridHandleRef, (unplacedItem, startMin, durationMin) => {
    const placed = toPlacedFromUnplaced(unplacedItem, startMin);
    p.onDropped?.(placed);
    for (const partner of mergedFlexiblePartners(placed, { startMin, durationMin }, p.model.placedBlocks)) {
      void p.commit(partner, { startMin: partner.startMin, durationMin: partner.durationMin, scope: 'today' });
    }
    void p.commit(placed, { startMin, durationMin, scope: 'today' });
  });

  const placeableItems = useMemo(
    () => p.model.unplacedBlocks.filter((item) => item.suggestedSlot !== null && !isGoogleMeeting(item)), [p.model.unplacedBlocks]
  );
  const externalDrag: ExternalGridDrag | null = unplacedDrag?.active
    ? { item: unplacedDrag.item, clientX: unplacedDrag.clientX, clientY: unplacedDrag.clientY }
    : null;

  const trayProps: React.ComponentProps<typeof UnplacedTray> = {
    unplacedBlocks: p.model.unplacedBlocks,
    placeableCount: placeableItems.length,
    noTimeCount: p.model.unplacedBlocks.filter((item) => item.suggestedSlot === null).length,
    language: p.language,
    todayIso: p.dateIso,
    isSyncingAutoPlace: p.isSyncingAutoPlace,
    draggingItemId: externalDrag?.item.id ?? null,
    onStartItemDrag: p.gridMode ? startUnplacedDrag : undefined,
    onOpenAutoPlaceSheet: p.onOpenAutoPlaceSheet,
    onAutoPlaceItem: (item) => void p.onConfirmAutoPlace([item]),
    onEditItem: (item) => p.onEditItem(toPlacedFromUnplaced(item, snapTo5(p.nowMinutes))),
    onCancelItem: (item) => p.onCancelItem(toPlacedFromUnplaced(item, p.nowMinutes), item),
    onPostponeItem: (item, targetIso) => void p.onPostponeUnplaced?.(item, targetIso),
  };

  // The same drag, for a sibling of the grid (Tasks panel); offered only while the grid is shown.
  const startExternalDrag = p.gridMode ? startUnplacedDrag : undefined;

  return { gridHandleRef, placeableItems, externalDrag, trayProps, startExternalDrag };
}
