import { useCallback, useEffect, useRef, useState } from 'react';
import type { DayTask, TaskRecurrence } from '../../types/rhythm/dayTask';
import type { PrayerAnchor } from '../../types/rhythm/waveOne';
import {
  draftFromTask, emptyDraft, planTaskSave,
  type TaskSavePlan, type TaskSheetDraft, type TaskSheetSeed,
} from './taskSheetDraft';

export interface UseTaskSheetDraftParams {
  isOpen: boolean;
  /** Absent/null = Add mode; DayTask = Edit mode. */
  task?: DayTask | null;
  lists: readonly string[];
  todayIso: string;
  seed?: TaskSheetSeed;
}

/**
 * Buffered draft state for Add and Edit task sheets.
 * Keyed by open session + task id so remote sync updates never clobber an open draft.
 */
export function useTaskSheetDraft({ isOpen, task, lists, todayIso, seed }: UseTaskSheetDraftParams) {
  const sessionKey = isOpen ? (task ? `edit:${task.id}` : `add:${seed?.scheduledDate ?? ''}T${seed?.scheduledTime ?? ''}`) : 'closed';
  const [draft, setDraft] = useState<TaskSheetDraft>(() => (isOpen && task ? draftFromTask(task) : emptyDraft(lists, seed)));
  const originalRef = useRef<DayTask | null>(isOpen ? (task ?? null) : null);
  const lastKeyRef = useRef<string>(sessionKey);

  useEffect(() => {
    if (sessionKey === lastKeyRef.current) return;
    lastKeyRef.current = sessionKey;
    originalRef.current = isOpen ? (task ?? null) : null;
    setDraft(isOpen && task ? draftFromTask(task) : emptyDraft(lists, seed));
  }, [sessionKey, isOpen, task, lists, seed]);

  const update = useCallback((patch: Partial<TaskSheetDraft>) => {
    setDraft((prev) => ({ ...prev, ...patch }));
  }, []);

  const setDate = useCallback((iso: string) => {
    setDraft((prev) => ({
      ...prev,
      scheduledDate: iso,
      ...(iso ? {} : { scheduledTime: '', prayerAnchor: null, allowOverlap: false }),
    }));
  }, []);

  const setTime = useCallback((time: string) => {
    setDraft((prev) => ({
      ...prev,
      scheduledTime: time,
      prayerAnchor: null,
      ...(time && !prev.scheduledDate ? { scheduledDate: todayIso } : {}),
      ...(!time ? { allowOverlap: false } : {}),
    }));
  }, [todayIso]);

  const setPrayerAnchor = useCallback((anchor: PrayerAnchor | null, resolvedTime24?: string) => {
    setDraft((prev) => ({
      ...prev,
      prayerAnchor: anchor,
      ...(anchor && !prev.scheduledDate ? { scheduledDate: todayIso } : {}),
      ...(anchor && resolvedTime24 ? { scheduledTime: resolvedTime24 } : {}),
    }));
  }, [todayIso]);

  const setRecurrence = useCallback((recurrence?: TaskRecurrence) => {
    setDraft((prev) => ({
      ...prev,
      recurrence,
      ...(recurrence && !prev.scheduledDate ? { scheduledDate: todayIso } : {}),
    }));
  }, [todayIso]);

  const dismissEmoji = useCallback(() => {
    setDraft((prev) => ({ ...prev, emoji: undefined, emojiDismissed: true }));
  }, []);

  const reset = useCallback(() => {
    setDraft(originalRef.current ? draftFromTask(originalRef.current) : emptyDraft(lists, seed));
  }, [lists, seed]);

  const planSave = useCallback(
    (autoEmoji?: string): TaskSavePlan => planTaskSave(originalRef.current, draft, todayIso, autoEmoji),
    [draft, todayIso],
  );

  return {
    draft,
    isEdit: Boolean(task),
    update,
    setDate,
    setTime,
    setPrayerAnchor,
    setRecurrence,
    dismissEmoji,
    reset,
    planSave,
  };
}
