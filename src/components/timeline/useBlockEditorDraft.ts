/** Draft state for BlockEditorSheet: start/duration, back-press close, conflict check and ripple preview. */
import { useMemo, useState } from 'react';
import type { DailyRhythmPlan, DynamicHabit, LifeProfile, PrayerTimeItem } from '../../types/dayrhythm';
import { formatMinutes24h } from '../../engines/prayerEngine';
import { checkSmartScheduleConflict, type DayTimelineModel, type DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import { haptic } from '../../services/hapticBridge';
import { isBlockingAnchor } from '../../engines/rhythm/timelineTypes';
import { POINT_TASK_SPAN_MIN } from '../../engines/rhythm/dayTaskPlacement';
import { buildOccupiedScheduleBlocks } from '../../engines/rhythm/occupiedSchedule';
import { DAY_MIN, DUR_MAX, toSpans } from './TimeScrubber';
import { QUICK_DEFER_PRESETS } from '../../engines/rhythm/cascadeShift';
import { rippleShiftFollowingBlocks } from './timelineRipple';
import { useBackPressHandler } from '../../utils/useBackPressHandler';

type DraftItem = Pick<DayTimelinePlacedItem, 'startMin' | 'durationMin' | 'dayTaskId' | 'habit'>;

/** A reminder habit, or a DayTask saved without a length: no duration to edit. */
export const isPointItem = (item: DraftItem): boolean =>
  item.habit?.reminderOnly === true || (Boolean(item.dayTaskId) && !item.durationMin);

/** Opening values. A point item keeps duration 0, so saving it never invents a length. */
export function initialDraft(item: DraftItem): { startMin: number; durationMin: number } {
  return {
    startMin: ((Math.round(item.startMin) % DAY_MIN) + DAY_MIN) % DAY_MIN,
    durationMin: isPointItem(item) ? 0 : Math.max(1, Math.min(DUR_MAX, Math.round(item.durationMin))),
  };
}

/** Minutes checked for conflicts: a point task still occupies the grid's 5-minute span. */
export const conflictSpanMin = (point: boolean, durationMin: number): number =>
  point ? Math.max(POINT_TASK_SPAN_MIN, durationMin) : durationMin;

type HabitSaveItem = Pick<
  DayTimelinePlacedItem,
  'id' | 'kind' | 'startMin' | 'durationMin' | 'dayTaskId' | 'habit' | 'isTodayOverride'
>;

/** Skip habit commits when neither start nor duration changed (avoids writing no-op dailyOverrides). */
export function shouldSkipHabitSave(
  item: HabitSaveItem,
  next: { startMin: number; durationMin: number; scope: 'today' | 'permanent' }
): boolean {
  if (item.kind !== 'habit' || !item.habit || item.id.startsWith('unplaced_')) return false;
  const init = initialDraft(item);
  const point = isPointItem(item);
  const unchanged = next.startMin === init.startMin && (point || next.durationMin === init.durationMin);
  return unchanged && (next.scope === 'today' || !item.isTodayOverride);
}

/** True when a permanent save will convert a magnet-linked habit to a fixed clock time. */
export function willDetachHabitMagnet(
  item: Pick<HabitSaveItem, 'id' | 'kind' | 'startMin' | 'durationMin' | 'dayTaskId' | 'habit'>,
  nextStartMin: number,
  liveHabit?: DynamicHabit
): boolean {
  if (item.kind !== 'habit') return false;
  const habit = liveHabit ?? item.habit;
  if (!habit?.magnet || habit.fixedTime24) return false;
  return item.id.startsWith('unplaced_') || nextStartMin !== initialDraft(item).startMin;
}

const NO_CONFLICT = { hasConflict: false, warnings: [] as string[], suggestedTime24: null as string | null, suggestedTime12Ar: null as string | null };

export function useBlockEditorDraft(p: {
  item: DayTimelinePlacedItem | null; model: DayTimelineModel; occupiedPlacedBlocks?: DayTimelinePlacedItem[];
  prayers: PrayerTimeItem[]; plan: DailyRhythmPlan;
  profile: LifeProfile; todayIso: string; isSaving: boolean; onClose: () => void;
  /** Live DayTask value: the open sheet's switch changes it while `item` stays a snapshot. */
  allowOverlap?: boolean;
}) {
  const { item, model, occupiedPlacedBlocks, prayers, plan, profile, todayIso, isSaving, onClose } = p;
  const liveItem = model.placedBlocks.find((b) => b.id === item?.id);
  const shares = p.allowOverlap ?? (liveItem ? liveItem.allowOverlap : item?.allowOverlap);
  const [startMin, setStartMin] = useState(0);
  const [durationMin, setDurationMin] = useState(30);

  useBackPressHandler(item !== null, () => { if (!isSaving) onClose(); }, 'sheet');

  // Set while rendering, not after paint: the sheet's first frame must already show this item's time.
  const [draftedItem, setDraftedItem] = useState<DayTimelinePlacedItem | null>(null);
  if (item !== draftedItem) {
    setDraftedItem(item);
    if (item) {
      const draft = initialDraft(item);
      setStartMin(draft.startMin); setDurationMin(draft.durationMin);
    }
  }

  // Read live habit state from model so in-place toggles (like lockMerge) reflect immediately while the sheet stays open.
  const liveHabit = useMemo(
    () => (item?.habit ? (model.placedBlocks.find((b) => b.habit?.id === item.habit!.id)?.habit ?? model.unplacedBlocks.find((u) => u.habit?.id === item.habit!.id)?.habit ?? item.habit) : undefined),
    [item, model.placedBlocks, model.unplacedBlocks]
  );
  // A reminder is a point: no duration, no conflict check, nothing to ripple.
  const reminder = liveHabit?.reminderOnly === true;
  const point = reminder || (item !== null && isPointItem(item));

  const occupiedSource = occupiedPlacedBlocks ?? model.placedBlocks;
  const occupiedBlocks = useMemo(
    () => (item ? buildOccupiedScheduleBlocks(occupiedSource, { excludeId: item.id, allowOverlap: Boolean(shares), liveHabit }) : []),
    [item, shares, liveHabit, occupiedSource]
  );
  const busySpans = useMemo(() => occupiedBlocks.flatMap((b) => toSpans(b.startMin, b.durationMin)), [occupiedBlocks]);
  const lockedSpans = useMemo(
    () => (item ? model.lockedBlocks.filter(isBlockingAnchor).flatMap((b) => toSpans(b.startMin, b.durationMin)) : []),
    [item, model.lockedBlocks]
  );

  const time24 = formatMinutes24h(startMin);
  const conflict = useMemo(() => (!item || reminder ? NO_CONFLICT : checkSmartScheduleConflict({
    time24, durationMinutes: conflictSpanMin(point, durationMin), dateIso: todayIso, prayers, plan, profile, occupiedBlocks,
  })), [item, reminder, point, time24, durationMin, todayIso, prayers, plan, profile, occupiedBlocks]);

  const ripplePresets = useMemo(
    () => (item ? QUICK_DEFER_PRESETS.map((shiftMin) => ({
      shiftMin, changes: rippleShiftFollowingBlocks({ anchorItem: item, placedBlocks: model.placedBlocks, lockedBlocks: model.lockedBlocks, shiftMin }),
    })) : []),
    [item, model.placedBlocks, model.lockedBlocks]
  );

  const applySuggestedTime = () => {
    const match = conflict.suggestedTime24?.match(/^(\d{1,2}):(\d{2})$/);
    if (match) { haptic('click'); setStartMin(Number(match[1]) * 60 + Number(match[2])); }
  };

  return { startMin, setStartMin, durationMin, setDurationMin, liveHabit, reminder, point, busySpans, lockedSpans, conflict, ripplePresets, applySuggestedTime };
}
