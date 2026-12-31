import type { TaskListActionProposal } from '../types/rhythm/integrations';
import { normalizeListName } from '../components/dashboard/dayTaskModel';
import { hasPrayerMutation } from '../ai/actions/day';
import { DEFAULT_LISTS, newId } from '../components/dashboard/useDayTasks';
import { taskRichFields } from './dayTaskActionFields';
import type { DayTask, DeletedWorkspaceSnapshot, TaskActionProposal, TaskExecutionResult } from '../types/dayrhythm';

type DayTaskWrite =
  | { kind: 'upsert'; task: DayTask }
  | { kind: 'patch'; id: string; changes: Partial<DayTask> }
  | { kind: 'remove'; id: string };

const resultStatus: Record<TaskActionProposal['operation'], string> = {
  create: 'created',
  update: 'updated',
  complete: 'completed',
  reopen: 'reopened',
  delete: 'deleted',
};

const normalizeTitle = (title: unknown) => (typeof title === 'string' ? title.replace(/\s+/g, ' ').trim() : '');
/** A create needs a name; no operation may store a title that is not text. */
const badTitle = ({ operation, title, restore }: TaskActionProposal) =>
  (title !== undefined && typeof title !== 'string') || (operation === 'create' && !restore && !normalizeTitle(title));

export function resolveDayTaskTargets(tasks: Iterable<DayTask>, action: TaskActionProposal): DayTask {
  const title = normalizeTitle(action.title);
  const matches: DayTask[] = [];
  for (const task of tasks) {
    if (task.deleted) continue;
    if (task.id === action.taskId) return task;
    if (normalizeTitle(task.title) === title) matches.push(task);
  }
  if (matches.length === 1) return matches[0];
  throw new Error(
    matches.length === 0
      ? `لم أجد مهمة باسم «${title}» — حدّث المهام وأعد المحاولة`
      : `توجد عدة مهام باسم «${title}» — حدّد المهمة المطلوبة`
  );
}

function plannedCreate(action: TaskActionProposal, nowMs: number): DayTask {
  if (action.restore) return { ...action.restore, updatedAtMs: nowMs };
  const listId = action.taskListId?.trim();
  const date = action.dueDateIso || undefined;
  return {
    id: newId(),
    title: action.title,
    notes: action.notes,
    listId: listId && listId !== '@default' ? listId : DEFAULT_LISTS[0],
    dueDate: date,
    scheduledDate: date,
    completed: false,
    priority: 'medium',
    subtasks: [],
    createdAt: nowMs,
    updatedAtMs: nowMs,
    ...taskRichFields(action, nowMs),
  };
}

function plannedPatch(action: TaskActionProposal, nowMs: number, task: DayTask): Partial<DayTask> {
  if (action.operation === 'complete') return { completed: true, completedAt: nowMs };
  if (action.operation === 'reopen') return { completed: false, completedAt: undefined };
  const listId = action.taskListId?.trim();
  return {
    ...(action.title && { title: action.title }),
    ...(listId && { listId: listId === '@default' ? DEFAULT_LISTS[0] : listId }),
    ...(action.notes !== undefined && { notes: action.notes }),
    // A new date moves the schedule (time kept); the deadline is only filled in when there is none.
    ...(action.dueDateIso && {
      scheduledDate: action.dueDateIso,
      rolledOver: undefined,
      ...(!task.dueDate && { dueDate: action.dueDateIso }),
    }),
    ...taskRichFields(action, nowMs, task),
  };
}

export function planDayTaskActions(actions: readonly TaskActionProposal[], tasks: readonly DayTask[], nowMs: number) {
  const byId = new Map(tasks.map((task) => [task.id, task]));
  const deletedSnapshots: DeletedWorkspaceSnapshot[] = [];
  const results: TaskExecutionResult[] = [];
  const writes: DayTaskWrite[] = [];
  for (const action of actions) {
    if (hasPrayerMutation(action) || badTitle(action) || !Object.hasOwn(resultStatus, action.operation)) throw new Error('إجراء غير صالح');
    const task = action.operation === 'create'
      ? plannedCreate(action, nowMs)
      : resolveDayTaskTargets(byId.values(), action);
    if (action.operation === 'create') {
      byId.set(task.id, task);
      writes.push({ kind: 'upsert', task });
    } else if (action.operation === 'delete') {
      byId.delete(task.id);
      writes.push({ kind: 'remove', id: task.id });
      deletedSnapshots.push({
        opId: `del_tk_${newId()}`,
        kind: 'task',
        title: task.title,
        taskListId: task.listId,
        notes: task.notes,
        dueDateIso: task.scheduledDate ?? task.dueDate,
        dayTask: task,
        deletedAtMs: nowMs,
      });
    } else {
      const changes = plannedPatch(action, nowMs, task);
      byId.set(task.id, { ...task, ...changes, updatedAtMs: nowMs });
      writes.push({ kind: 'patch', id: task.id, changes });
    }
    results.push({
      id: task.id,
      title: action.title || task.title,
      taskListId: byId.get(task.id)?.listId ?? task.listId,
      operation: action.operation,
      status: resultStatus[action.operation],
    });
  }
  return { writes, results, deletedSnapshots };
}

export function planTaskLists(actions: readonly TaskListActionProposal[], lists: readonly string[]) {
  const names = new Set(lists);
  const valid = (value: string) => typeof value === 'string' && value.trim() && value.trim() !== '@default'
    && !DEFAULT_LISTS.includes(value.trim()) && value.trim() === normalizeListName(value);
  return actions.map(action => {
    const { operation, listName, newName } = action;
    if (hasPrayerMutation(action) || !valid(listName)) throw new Error('اسم قائمة غير صالح');
    const name = listName.trim();
    if (operation === 'create_list' && !names.has(name)) {
      names.add(name);
      return { operation, name, status: 'created' };
    }
    if (!names.has(name)) throw new Error('القائمة غير موجودة');
    if (operation === 'rename_list' && newName && valid(newName) && !names.has(newName.trim())) {
      names.delete(name);
      names.add(newName.trim());
      return { operation, name, newName: newName.trim(), status: 'renamed' };
    }
    if (operation === 'delete_list') {
      names.delete(name);
      return { operation, name, status: 'deleted' };
    }
    throw new Error('تعذر تعديل القائمة');
  });
}
