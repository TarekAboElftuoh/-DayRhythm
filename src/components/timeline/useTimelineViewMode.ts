import { useCallback, useState } from 'react';

export type TimelineViewMode = 'grid' | 'list';

const TIMELINE_VIEW_STORAGE_KEY = 'dayrhythm_timeline_view';

const readStoredViewMode = (): TimelineViewMode => {
  try {
    const raw = localStorage.getItem(TIMELINE_VIEW_STORAGE_KEY);
    return raw === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
};

/** Local-only persistence for grid/list view mode. Never writes when `listOnly` is true. */
export function useTimelineViewMode(
  listOnly = false
): [TimelineViewMode, (next: TimelineViewMode) => void] {
  const [viewMode, setViewModeState] = useState<TimelineViewMode>(readStoredViewMode);

  const setViewMode = useCallback(
    (next: TimelineViewMode) => {
      setViewModeState(next);
      if (listOnly) return;
      try {
        localStorage.setItem(TIMELINE_VIEW_STORAGE_KEY, next);
      } catch {
        // Ignore blocked or unavailable localStorage.
      }
    },
    [listOnly]
  );

  return [viewMode, setViewMode];
}
