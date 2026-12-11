import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { DayTimelinePlacedItem } from '../../engines/lifeRhythmEngine';
import {
  getEventOverlap,
  subscribeEventOverlap,
  toggleEventOverlap,
} from '../../engines/rhythm/eventOverlapPrefs';
import { cleanCalendarText, splitLeadingEmoji } from '../../services/api/blockDisplay';
import {
  executeEventEditSavePlan,
  planEventEditSave,
  type EventDetailsPatch,
  type EventEditSaveOutcome,
} from './planEventEditSave';

export type UpdateEventDetails = (
  item: DayTimelinePlacedItem,
  details: EventDetailsPatch
) => Promise<boolean>;

export interface UseEventEditDraftParams {
  item: DayTimelinePlacedItem | null;
  seedStartMin: number;
  startMin: number;
  seedDurationMin: number;
  durationMin: number;
  calendarConnected?: boolean;
  isSaving?: boolean;
  onUpdateEventDetails?: UpdateEventDetails;
  onSaveTime: (
    item: DayTimelinePlacedItem,
    next: { startMin: number; durationMin: number; scope: 'today' }
  ) => Promise<void> | void;
  onClose: () => void;
}

/** Manages title/description seeds, editable gate, immediate allowOverlap toggle, and ordered saveAll(). */
export function useEventEditDraft({
  item,
  seedStartMin,
  startMin,
  seedDurationMin,
  durationMin,
  calendarConnected = false,
  isSaving = false,
  onUpdateEventDetails,
  onSaveTime,
  onClose,
}: UseEventEditDraftParams) {
  const seedTitle = item ? splitLeadingEmoji(item.title, '').cleanTitle || item.title : '';
  const fullDescriptionText = item ? cleanCalendarText(item.scheduleBlock?.description ?? '') : '';
  // The block appends the event's location as a last "📍" line: keep it out of the editable description.
  const seedDescription = fullDescriptionText.replace(/(^|\n)📍 [^\n]*$/, '');

  const [title, setTitle] = useState(seedTitle);
  const [description, setDescription] = useState(seedDescription);
  const [savingDetails, setSavingDetails] = useState(false);
  const savingRef = useRef(false);

  const itemId = item?.id ?? null;
  useEffect(() => {
    setTitle(seedTitle);
    setDescription(seedDescription);
  }, [itemId, seedTitle, seedDescription]);

  // Same key the timeline builder reads.
  const overlapKey = item ? (item.googleEventId ?? item.scheduleBlockId ?? '') : '';
  const allowOverlap = useSyncExternalStore(subscribeEventOverlap, () => getEventOverlap(overlapKey));
  const setAllowOverlap = (next: boolean) => {
    if (overlapKey && next !== getEventOverlap(overlapKey)) {
      toggleEventOverlap(overlapKey);
    }
  };

  const editable = Boolean(
    item &&
      onUpdateEventDetails &&
      calendarConnected &&
      !item.scheduleBlock?.isMidnightTail &&
      (item.googleEventId ?? item.scheduleBlock?.googleEventId)
  );

  const plan = planEventEditSave({
    editable,
    seedTitle,
    title,
    seedDescription,
    description,
    seedStartMin,
    startMin,
    seedDurationMin,
    durationMin,
  });

  const titleDirty = editable && title.trim() !== seedTitle.trim();
  const descriptionDirty = editable && description !== seedDescription;
  const detailsDirty = titleDirty || descriptionDirty;
  const timeDirty = plan.saveTime;
  const isDirty = detailsDirty || timeDirty;
  const busy = isSaving || savingDetails;

  const saveAll = async (): Promise<EventEditSaveOutcome> => {
    if (!item || savingRef.current) return 'aborted';
    savingRef.current = true;
    setSavingDetails(Boolean(plan.detailsPatch));
    try {
      return await executeEventEditSavePlan(plan, {
        saveDetails: onUpdateEventDetails ? (patch) => onUpdateEventDetails(item, patch) : undefined,
        saveTime: (scope) => onSaveTime(item, { startMin, durationMin, scope }),
        onClose,
      });
    } finally {
      savingRef.current = false;
      setSavingDetails(false);
    }
  };

  return {
    title,
    setTitle,
    description,
    setDescription,
    seedTitle,
    seedDescription,
    fullDescriptionText,
    editable,
    allowOverlap,
    setAllowOverlap,
    titleDirty,
    descriptionDirty,
    detailsDirty,
    timeDirty,
    isDirty,
    canSave: plan.canSave,
    busy,
    saveAll,
  };
}
