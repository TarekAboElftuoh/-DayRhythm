/** Lets a sibling of the time grid (the Tasks panel) start the grid's own pointer drag. */
import React, { createContext, useContext, useEffect, useState } from 'react';
import type { DayTask } from '../../types/rhythm/dayTask';
import type { DayTimelineUnplacedItem } from '../../engines/rhythm/timelineTypes';

export type StartGridDrag = (item: DayTimelineUnplacedItem, e: React.PointerEvent<HTMLElement>) => void;

type Update = (current: StartGridDrag | null) => StartGridDrag | null;

const StartContext = createContext<StartGridDrag | null>(null);
const RegisterContext = createContext<((update: Update) => void) | null>(null);

export const GridDragBridgeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [start, setStart] = useState<StartGridDrag | null>(null);
  return (
    <RegisterContext.Provider value={setStart}>
      <StartContext.Provider value={start}>{children}</StartContext.Provider>
    </RegisterContext.Provider>
  );
};

/** Called by the mounted grid. `start` must be referentially stable; undefined = no grid shown. */
export function useRegisterGridDragStart(start: StartGridDrag | undefined): void {
  const register = useContext(RegisterContext);
  useEffect(() => {
    if (!register || !start) return undefined;
    register(() => start);
    // Only drop our own entry: a newer grid may already have registered.
    return () => register((current) => (current === start ? null : current));
  }, [register, start]);
}

/** null while no grid can accept a drop (or outside the provider). */
export const useGridDragStart = (): StartGridDrag | null => useContext(StartContext);

/** Same shape and id as the tray row `placeDayTasks` builds, so the drop commits like a tray drop. */
export const dayTaskToUnplacedItem = (t: DayTask): DayTimelineUnplacedItem => ({
  id: `unplaced_daytask_${t.id}`,
  kind: 'task',
  sourceId: t.id,
  title: t.title,
  emoji: t.emoji ?? '☑️',
  durationMin: t.durationMin ?? 0,
  requestedStartMin: null,
  conflictKind: 'anchor_unavailable',
  conflictReasonAr: '',
  suggestedSlot: null,
  dayTaskId: t.id,
});
