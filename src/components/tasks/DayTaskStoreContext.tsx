import React, { createContext, useContext, useMemo } from 'react';
import type { DayTask, DayTaskStoreApi } from '../../types/rhythm/dayTask';

export interface DayTaskLookup {
  get(id: string): DayTask | undefined;
  patch(id: string, changes: Partial<DayTask>): void;
  upsert?: (task: DayTask) => void;
}

const DayTaskContext = createContext<DayTaskLookup | null>(null);

export const DayTaskStoreProvider: React.FC<{
  store: Pick<DayTaskStoreApi, 'tasks' | 'patch'> & Partial<Pick<DayTaskStoreApi, 'upsert'>>;
  children: React.ReactNode;
}> = ({ store: { tasks, patch, upsert }, children }) => {
  const value = useMemo<DayTaskLookup>(
    () => ({ get: (id) => tasks.find((t) => t.id === id), patch, upsert }),
    [tasks, patch, upsert],
  );
  return <DayTaskContext.Provider value={value}>{children}</DayTaskContext.Provider>;
};

/** null outside the provider. */
export const useDayTaskStore = (): DayTaskLookup | null => useContext(DayTaskContext);
