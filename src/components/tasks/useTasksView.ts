import { useState } from 'react';
import { writeStorage } from '../../utils/persistedSetter';
import type { TaskFilters, TaskLens } from './taskTypes';

const KEY = 'dr.tasksView.v1';
export const TASK_LENSES: readonly TaskLens[] = ['inbox', 'today', 'upcoming', 'all'];
const NO_FILTERS: TaskFilters = { query: '', priority: null, listId: null, hideCompleted: false };

interface ViewState { lens: TaskLens; filters: TaskFilters }

function load(): ViewState {
  const view: ViewState = { lens: 'today', filters: { ...NO_FILTERS } };
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return view;
    if ('lens' in raw) view.lens = TASK_LENSES.find((l) => l === raw.lens) ?? view.lens;
    if ('priority' in raw && (raw.priority === 'high' || raw.priority === 'medium' || raw.priority === 'low')) {
      view.filters.priority = raw.priority;
    }
    if ('listId' in raw && typeof raw.listId === 'string') view.filters.listId = raw.listId;
    if ('hideCompleted' in raw) view.filters.hideCompleted = raw.hideCompleted === true;
  } catch {
    // Blocked or corrupt storage: start from the defaults.
  }
  return view;
}

/** Lens + filters of the Tasks panel. Stored only from user taps; the search text is never stored. */
export function useTasksView(lists: readonly string[]) {
  const [view, setView] = useState(load);

  const save = (next: ViewState) => {
    setView(next);
    const { priority, listId, hideCompleted } = next.filters;
    writeStorage(KEY, JSON.stringify({ lens: next.lens, priority, listId, hideCompleted }));
  };

  // A removed list can no longer be the active filter.
  const listId = view.filters.listId !== null && lists.includes(view.filters.listId) ? view.filters.listId : null;
  const filters: TaskFilters = { ...view.filters, listId };

  return {
    lens: view.lens,
    filters,
    activeFilterCount: Number(filters.priority !== null) + Number(listId !== null) + Number(filters.hideCompleted),
    setLens: (lens: TaskLens) => save({ ...view, lens }),
    setFilters: (changes: Partial<Omit<TaskFilters, 'query'>>) => save({ ...view, filters: { ...view.filters, ...changes } }),
    setQuery: (query: string) => setView({ ...view, filters: { ...view.filters, query } }),
    clearFilters: () => save({ ...view, filters: { ...NO_FILTERS } }),
  };
}
