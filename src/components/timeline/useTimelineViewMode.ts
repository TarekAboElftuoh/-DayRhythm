import { useCallback, useEffect, useState, type SetStateAction } from 'react';
import { TIMELINE_PREFS_EVENT, TIMELINE_PREFS_REMOTE_EVENT } from '../../engines/rhythm/eventOverlapPrefs';

export type TimelineViewMode = 'grid' | 'list';

export const TIMELINE_VIEW_STORAGE_KEY = 'dayrhythm_timeline_view';
export const SHOW_SYSTEM_EVENTS_STORAGE_KEY = 'dayrhythm_show_system_events';
export { TIMELINE_PREFS_EVENT, TIMELINE_PREFS_REMOTE_EVENT };


export interface TimelinePrefsPatch {
  eventOverlap?: Record<string, true>;
  timelineView?: TimelineViewMode;
  showSystemEvents?: boolean;
}

export const readStoredViewMode = (): TimelineViewMode => {
  try {
    return localStorage.getItem(TIMELINE_VIEW_STORAGE_KEY) === 'list' ? 'list' : 'grid';
  } catch {
    return 'grid';
  }
};

export const readStoredShowSystemEvents = (): boolean => {
  try {
    const raw = localStorage.getItem(SHOW_SYSTEM_EVENTS_STORAGE_KEY);
    return raw === null ? true : raw === 'true';
  } catch {
    return true;
  }
};

/** Shared timeline view mode reader/setter; forced compact (`listOnly`) stays local. */
export function useTimelineViewMode(
  listOnly = false
): [TimelineViewMode, (next: TimelineViewMode) => void] {
  const [viewMode, setViewModeState] = useState<TimelineViewMode>(readStoredViewMode);

  useEffect(() => {
    const onPrefs = (ev: Event) => {
      const next = (ev as CustomEvent<TimelinePrefsPatch>).detail?.timelineView;
      if (next === 'grid' || next === 'list') setViewModeState(next);
    };
    window.addEventListener(TIMELINE_PREFS_REMOTE_EVENT, onPrefs);
    window.addEventListener(TIMELINE_PREFS_EVENT, onPrefs);
    return () => {
      window.removeEventListener(TIMELINE_PREFS_REMOTE_EVENT, onPrefs);
      window.removeEventListener(TIMELINE_PREFS_EVENT, onPrefs);
    };
  }, []);

  const setViewMode = useCallback(
    (next: TimelineViewMode) => {
      setViewModeState(next);
      if (listOnly) return;
      try {
        localStorage.setItem(TIMELINE_VIEW_STORAGE_KEY, next);
      } catch {
        // Ignore blocked or unavailable localStorage.
      }
      window.dispatchEvent(new CustomEvent<TimelinePrefsPatch>(TIMELINE_PREFS_EVENT, { detail: { timelineView: next } }));
    },
    [listOnly]
  );

  return [viewMode, setViewMode];
}

/** Shared show-system-events reader/setter across today and tomorrow timelines. */
export function useShowSystemEvents(): [boolean, (updater: SetStateAction<boolean>) => void] {
  const [showSystem, setShowSystemState] = useState<boolean>(readStoredShowSystemEvents);

  useEffect(() => {
    const onPrefs = (ev: Event) => {
      const next = (ev as CustomEvent<TimelinePrefsPatch>).detail?.showSystemEvents;
      if (typeof next === 'boolean') setShowSystemState(next);
    };
    window.addEventListener(TIMELINE_PREFS_REMOTE_EVENT, onPrefs);
    window.addEventListener(TIMELINE_PREFS_EVENT, onPrefs);
    return () => {
      window.removeEventListener(TIMELINE_PREFS_REMOTE_EVENT, onPrefs);
      window.removeEventListener(TIMELINE_PREFS_EVENT, onPrefs);
    };
  }, []);

  const setShowSystem = useCallback((updater: SetStateAction<boolean>) => {
    setShowSystemState((prev) => {
      const next = typeof updater === 'function' ? updater(prev) : updater;
      try {
        localStorage.setItem(SHOW_SYSTEM_EVENTS_STORAGE_KEY, String(next));
      } catch {
        // Ignore blocked or unavailable localStorage.
      }
      window.dispatchEvent(new CustomEvent<TimelinePrefsPatch>(TIMELINE_PREFS_EVENT, { detail: { showSystemEvents: next } }));
      return next;
    });
  }, []);

  return [showSystem, setShowSystem];
}
