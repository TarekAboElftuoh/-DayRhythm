import { useCallback, useEffect, useState } from 'react';
import type { DayTask, Subtask, TaskPriority } from '../../types/rhythm/dayTask';
import type { ComposerFields } from './ComposerPills';
import { buildNewDayTask } from './newDayTask';

interface UseAddTaskDraftParams {
  isOpen: boolean;
  lists: readonly string[];
  todayIso: string;
}

/** Memory-only draft state for AddTaskSheet. Never persisted to storage; resets on close. */
export function useAddTaskDraft({ isOpen, lists, todayIso }: UseAddTaskDraftParams) {
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [picked, setPicked] = useState<Partial<ComposerFields>>({});
  const [subtasks, setSubtasks] = useState<Subtask[]>([]);

  const reset = useCallback(() => {
    setTitle('');
    setPriority('medium');
    setPicked({});
    setSubtasks([]);
  }, []);

  useEffect(() => {
    if (!isOpen) reset();
  }, [isOpen, reset]);

  const defaultList = lists[0] ?? 'عام';
  const fields: ComposerFields = {
    ...picked,
    priority,
    listId: picked.listId && lists.includes(picked.listId) ? picked.listId : defaultList,
    scheduledDate: picked.scheduledDate ?? '',
  };

  const changeFields = useCallback(({ priority: nextPriority, ...rest }: Partial<ComposerFields>) => {
    if (nextPriority) setPriority(nextPriority);
    setPicked((prev) => ({ ...prev, ...rest }));
  }, []);

  const buildTask = useCallback(
    (emoji?: string): DayTask | null => {
      const text = title.trim();
      if (!text) return null;
      // A scheduled time or repeat rule requires a day to sit on.
      const day = fields.scheduledDate || (fields.scheduledTime || fields.recurrence ? todayIso : undefined);
      return buildNewDayTask({
        ...fields,
        title: text,
        emoji: emoji || undefined,
        scheduledDate: day,
        subtasks,
      });
    },
    [title, fields, todayIso, subtasks],
  );

  return { title, setTitle, fields, changeFields, subtasks, setSubtasks, reset, buildTask };
}
