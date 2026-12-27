import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { haptic } from '../../services/hapticBridge';
import type { TimeGridHandle } from './TimeGrid';
import { useTimeGridKeyboard, type TimelineUndoEntry } from './useTimeGridKeyboard';

type KeyboardInputs = Pick<Parameters<typeof useTimeGridKeyboard>[0],
  'enabled' | 'placedBlocks' | 'lockedBlocks' | 'focusedItemId' | 'canUndo'>;

interface KeyboardActions extends KeyboardInputs {
  gridHandleRef: RefObject<TimeGridHandle | null>;
  setFocusedItemId: Dispatch<SetStateAction<string | null>>;
  pushUndo: (entry: TimelineUndoEntry) => void;
  getPrevAnchor: (item: DayTimelinePlacedItem) => DayTimelinePlacedItem['anchor'];
  commit: (item: DayTimelinePlacedItem, next: { startMin: number; durationMin: number; scope: 'today' }) => Promise<void>;
  onMoveToUnplaced?: (item: DayTimelinePlacedItem) => unknown;
  onUndo: () => Promise<void>;
}

export function useTimelineKeyboardActions({
  gridHandleRef, setFocusedItemId, pushUndo, getPrevAnchor, commit, onMoveToUnplaced, onUndo, ...inputs
}: KeyboardActions) {
  useTimeGridKeyboard({
    ...inputs,
    onNudgeItem: (item, nextStartMin) => {
      pushUndo({ type: 'move', changes: [{ item, prevStartMin: item.startMin, prevDurationMin: item.durationMin, prevAnchor: getPrevAnchor(item) }] });
      haptic('tick');
      void commit(item, { startMin: nextStartMin, durationMin: item.durationMin, scope: 'today' });
    },
    onUnplaceItem: (item) => {
      if (!onMoveToUnplaced) return;
      pushUndo({ type: 'unplace', item, prevStartMin: item.startMin, prevDurationMin: item.durationMin, prevAnchor: getPrevAnchor(item) });
      haptic('click');
      setFocusedItemId((prev) => (prev === item.id ? null : prev));
      void onMoveToUnplaced(item);
    },
    onUndo: () => { haptic('click'); void onUndo(); },
    onJumpToNow: () => gridHandleRef.current?.scrollToNow(),
  });
}
