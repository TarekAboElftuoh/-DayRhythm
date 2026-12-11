import { useState } from 'react';
import { writeStorage } from '../../utils/persistedSetter';
import type { TaskFilters, TaskSort, TaskView } from './taskTypes';

const KEY = 'dr.tasksView.v1';
export const TASK_VIEWS: readonly TaskView[] = ['today', 'upcoming', 'all', 'done'];
export const TASK_SORTS: readonly TaskSort[] = ['due', 'priority', 'created'];
const NO_FILTERS: TaskFilters = { query: '', priority: null, listId: null };

interface ViewState { view: TaskView; sort: TaskSort; filters: TaskFilters }

function load(): ViewState {
  const state: ViewState = { view: 'today', sort: 'due', filters: { ...NO_FILTERS } };
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (!raw || typeof raw !== 'object') return state;
    const savedView = 'view' in raw ? raw.view : 'lens' in raw ? raw.lens : undefined;
    state.view = TASK_VIEWS.find((v) => v === savedView) ?? 'today';
    if ('sort' in raw) state.sort = TASK_SORTS.find((s) => s === raw.sort) ?? 'due';
    if ('priority' in raw && (raw.priority === 'high' || raw.priority === 'medium' || raw.priority === 'low')) {
      state.filters.priority = raw.priority;
    }
    if ('listId' in raw && typeof raw.listId === 'string') state.filters.listId = raw.listId;
  } catch {
    // Blocked or corrupt storage: start from defaults.
  }
  return state;
}

/** View, sort, and filters of the Tasks panel. Persisted only from user taps; search text is never stored. */
export function useTasksView(lists: readonly string[]) {
  const [state, setState] = useState(load);

  const save = (next: ViewState) => {
    setState(next);
    const { priority, listId } = next.filters;
    writeStorage(KEY, JSON.stringify({ view: next.view, sort: next.sort, priority, listId }));
  };

  // A removed list can no longer be the active filter.
  const listId = state.filters.listId !== null && lists.includes(state.filters.listId) ? state.filters.listId : null;
  const filters: TaskFilters = { ...state.filters, listId };

  return {
    view: state.view,
    sort: state.sort,
    filters,
    activeFilterCount: Number(filters.priority !== null) + Number(listId !== null),
    setView: (view: TaskView) => save({ ...state, view }),
    setSort: (sort: TaskSort) => save({ ...state, sort }),
    setFilters: (changes: Partial<Omit<TaskFilters, 'query'>>) => save({ ...state, filters: { ...state.filters, ...changes } }),
    setQuery: (query: string) => setState({ ...state, filters: { ...state.filters, query } }),
    clearFilters: () => save({ ...state, filters: { ...NO_FILTERS } }),
  };
}
