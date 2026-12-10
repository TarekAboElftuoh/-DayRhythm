import type { DayTask } from '../types/rhythm/dayTask';
import type { ChatRequestPayload } from '../services/gemini/config';

export function toWireTask(t: DayTask): NonNullable<ChatRequestPayload['tasks']>[number] {
  return {
    id: t.id,
    taskListId: t.listId,
    taskListTitle: t.listId,
    title: t.title,
    status: t.completed ? 'completed' : 'needsAction',
    due: t.scheduledDate ?? t.dueDate,
  };
}
