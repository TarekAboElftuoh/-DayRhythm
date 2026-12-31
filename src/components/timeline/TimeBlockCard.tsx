import React from 'react';
import type { AppLanguage } from '../../types/dayrhythm';
import type { DayTimelineLockedBlock, DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import type { BackgroundGridItem } from './types';
import type { ColumnSlot } from './timelineColumns';
import type { Piece } from './puzzleLayout';
import type { CardPiece } from './PuzzlePieces';
import { BackgroundTimeBlockCard, LockedTimeBlockCard } from './TimeBlockStaticCards';
import { ActiveTimeBlockCard, type DockedSystemView } from './TimeBlockActiveCard';

export type { DockedSystemView } from './TimeBlockActiveCard';

type TimeBlockCardProps =
  | {
      variant: 'locked';
      block: DayTimelineLockedBlock;
      /** Lane slot when adjacent anchors overlap; a lane (cols > 1) renders one compact line. */
      slot?: ColumnSlot;
      topPx: number;
      heightPx: number;
      sliceStartMin?: number;
      sliceEndMin?: number;
      isContinuation?: boolean;
      language: AppLanguage;
      isNow: boolean;
      isBlockedFlash?: boolean;
      nowOffsetPx?: number;
    }
  | {
      variant: 'background';
      slot?: ColumnSlot;
      piece?: Piece;
      item: BackgroundGridItem;
      topPx: number;
      heightPx: number;
      language: AppLanguage;
      isNow: boolean;
      isBlockedFlash?: boolean;
    }
  | {
      variant: 'active';
      slot?: ColumnSlot;
      piece?: CardPiece;
      reserve?: boolean;
      item: DayTimelinePlacedItem;
      topPx: number;
      heightPx: number;
      language: AppLanguage;
      isNow: boolean;
      nowOffsetPx?: number;
      isDragging?: boolean;
      shiftPx?: number;
      /** System pills docked inside this card; they take no lane and never shrink the card. */
      dockedSystems?: DockedSystemView[];
      onSelect?: (item: DayTimelinePlacedItem) => void;
      onMovePointerDown?: (
        e: React.PointerEvent<HTMLElement>,
        item: DayTimelinePlacedItem,
        fromHandle?: boolean
      ) => void;
      onResizePointerDown?: (e: React.PointerEvent<HTMLElement>, item: DayTimelinePlacedItem) => void;
      onPointerMove?: (e: React.PointerEvent<HTMLElement>) => void;
      onPointerEnd?: (e: React.PointerEvent<HTMLElement>) => void;
    };

export const TimeBlockCard = React.memo(function TimeBlockCard(props: TimeBlockCardProps) {
  if (props.variant === 'locked') {
    return (
      <LockedTimeBlockCard
        block={props.block}
        slot={props.slot}
        topPx={props.topPx}
        heightPx={props.heightPx}
        sliceStartMin={props.sliceStartMin}
        sliceEndMin={props.sliceEndMin}
        isContinuation={props.isContinuation}
        language={props.language}
        isNow={props.isNow}
        isBlockedFlash={props.isBlockedFlash}
        nowOffsetPx={props.nowOffsetPx}
      />
    );
  }

  if (props.variant === 'background') {
    return (
      <BackgroundTimeBlockCard
        slot={props.slot}
        piece={props.piece}
        item={props.item}
        topPx={props.topPx}
        heightPx={props.heightPx}
        language={props.language}
        isNow={props.isNow}
      />
    );
  }

  return (
    <ActiveTimeBlockCard
      slot={props.slot}
      piece={props.piece}
      reserve={props.reserve}
      item={props.item}
      topPx={props.topPx}
      heightPx={props.heightPx}
      language={props.language}
      isNow={props.isNow}
      nowOffsetPx={props.nowOffsetPx}
      isDragging={props.isDragging}
      shiftPx={props.shiftPx}
      dockedSystems={props.dockedSystems}
      onSelect={props.onSelect}
      onMovePointerDown={props.onMovePointerDown}
      onResizePointerDown={props.onResizePointerDown}
      onPointerMove={props.onPointerMove}
      onPointerEnd={props.onPointerEnd}
    />
  );
});
