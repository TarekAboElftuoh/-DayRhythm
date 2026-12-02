import { useCallback, useEffect, useRef, useState } from 'react';
import type React from 'react';
import type { DynamicHabitAnchor } from '../../types/dayrhythm';
import type { DayTimelineLockedBlock, DayTimelinePlacedItem, DayTimelineUnplacedItem } from '../../engines/lifeRhythmEngine';
import { isBlockingAnchor } from '../../engines/rhythm/timelineTypes';
import { haptic } from '../../services/hapticBridge';
import { MIN_DURATION_MIN, normalizeLockedIntervals, resolveMoveClamped } from './timelineCollision';
import type { TimeGridHandle } from './TimeGrid';

export type TimelineUndoEntry =
  | {
      type: 'move';
      changes: Array<{
        item: DayTimelinePlacedItem;
        prevStartMin: number;
        prevDurationMin: number;
        prevAnchor?: DynamicHabitAnchor;
      }>;
    }
  | { type: 'drop'; item: DayTimelinePlacedItem }
  | {
      type: 'unplace';
      item: DayTimelinePlacedItem;
      prevStartMin: number;
      prevDurationMin: number;
      prevAnchor?: DynamicHabitAnchor;
    };

function isEditableElement(el: EventTarget | null): boolean {
  if (!(el instanceof HTMLElement)) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

export function useTimeGridKeyboard(params: {
  enabled: boolean;
  placedBlocks: DayTimelinePlacedItem[];
  lockedBlocks: DayTimelineLockedBlock[];
  focusedItemId: string | null;
  canUndo: boolean;
  onNudgeItem: (item: DayTimelinePlacedItem, nextStartMin: number) => void;
  onUnplaceItem: (item: DayTimelinePlacedItem) => void;
  onUndo: () => void;
  onJumpToNow: () => void;
}) {
  const ref = useRef(params);
  ref.current = params;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const p = ref.current;
      if (!p.enabled) return;
      if (isEditableElement(e.target) || isEditableElement(document.activeElement)) return;

      const keyLower = e.key.toLowerCase();

      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && (keyLower === 'z' || e.code === 'KeyZ')) {
        if (!p.canUndo) return;
        e.preventDefault();
        p.onUndo();
        return;
      }

      if (!e.ctrlKey && !e.metaKey && !e.altKey && !e.shiftKey && (keyLower === 'n' || e.code === 'KeyN')) {
        e.preventDefault();
        p.onJumpToNow();
        return;
      }

      const activeDomId =
        document.activeElement instanceof HTMLElement
          ? document.activeElement.closest<HTMLElement>('[data-timeline-item-id]')?.getAttribute('data-timeline-item-id') ?? null
          : null;
      const targetId = activeDomId ?? p.focusedItemId;
      const targetItem = targetId ? p.placedBlocks.find((b) => b.id === targetId) ?? null : null;

      if (e.key === 'Delete' && !e.altKey && !e.ctrlKey && !e.metaKey) {
        if (!targetItem) return;
        e.preventDefault();
        p.onUnplaceItem(targetItem);
        return;
      }

      if ((e.key === 'ArrowUp' || e.key === 'ArrowDown') && e.altKey && !e.ctrlKey && !e.metaKey) {
        if (!targetItem) return;
        e.preventDefault();
        const delta = e.key === 'ArrowUp' ? -5 : 5;
        const locked = normalizeLockedIntervals(p.lockedBlocks.filter(isBlockingAnchor));
        const dur = Math.max(MIN_DURATION_MIN, Math.round(targetItem.durationMin / 5) * 5);
        const res = resolveMoveClamped(targetItem.startMin + delta, dur, targetItem.startMin, locked, 5, targetItem.startMin, 0);
        if (res.startMin !== targetItem.startMin) p.onNudgeItem(targetItem, res.startMin);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}

export interface UnplacedDragState {
  item: DayTimelineUnplacedItem;
  pointerId: number;
  startX: number;
  startY: number;
  clientX: number;
  clientY: number;
  active: boolean;
}

export function useUnplacedGridDrag(
  gridHandleRef: React.MutableRefObject<TimeGridHandle | null>,
  onDrop: (item: DayTimelineUnplacedItem, startMin: number, durationMin: number) => void
) {
  const [drag, setDrag] = useState<UnplacedDragState | null>(null);
  const dragRef = useRef<UnplacedDragState | null>(null);
  const onDropRef = useRef(onDrop);
  onDropRef.current = onDrop;

  const startDrag = useCallback((item: DayTimelineUnplacedItem, e: React.PointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const s: UnplacedDragState = { item, pointerId: e.pointerId, startX: e.clientX, startY: e.clientY, clientX: e.clientX, clientY: e.clientY, active: false };
    dragRef.current = s;
    setDrag(s);
  }, []);

  const hasSession = Boolean(drag);
  useEffect(() => {
    if (!hasSession) return;
    const onMove = (e: PointerEvent) => {
      const s = dragRef.current;
      if (!s || e.pointerId !== s.pointerId) return;
      const active = s.active || Math.hypot(e.clientX - s.startX, e.clientY - s.startY) >= 6;
      if (active && !s.active) haptic('tick');
      const next = { ...s, clientX: e.clientX, clientY: e.clientY, active };
      dragRef.current = next;
      setDrag(next);
      if (active && e.clientY > window.innerHeight - 64) window.scrollBy({ top: 14 });
      else if (active && e.clientY < 64) window.scrollBy({ top: -14 });
    };
    const onTouchMove = (e: TouchEvent) => { if (dragRef.current?.active && e.cancelable) e.preventDefault(); };
    const finish = (commit: boolean, x: number, y: number) => {
      const s = dragRef.current;
      dragRef.current = null;
      setDrag(null);
      if (!commit || !s?.active) return;
      const hit = gridHandleRef.current?.resolveExternalDrop(s.item, x, y);
      if (!hit) return;
      haptic('click');
      onDropRef.current(s.item, hit.startMin, hit.durationMin);
    };
    const onUp = (e: PointerEvent) => { if (dragRef.current?.pointerId === e.pointerId) finish(true, e.clientX, e.clientY); };
    const onCancel = (e: PointerEvent) => { if (dragRef.current?.pointerId === e.pointerId) finish(false, 0, 0); };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape' && dragRef.current) { e.preventDefault(); finish(false, 0, 0); } };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
    window.addEventListener('keydown', onKey, true);
    window.addEventListener('touchmove', onTouchMove, { passive: false });
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      window.removeEventListener('keydown', onKey, true);
      window.removeEventListener('touchmove', onTouchMove);
    };
  }, [hasSession, gridHandleRef]);

  return { unplacedDrag: drag, startUnplacedDrag: startDrag };
}
