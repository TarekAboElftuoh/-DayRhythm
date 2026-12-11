import { createContext, useContext } from 'react';
import type { TaskSheetSeed } from './taskSheetDraft';

/** Opens the full task editor over whatever is on screen, without switching tabs. */
export type OpenTaskEditor = (dayTaskId: string) => void;

/** Opens the unified task sheet in Add mode, optionally seeded with a date/time. */
export type OpenTaskCreator = (seed?: TaskSheetSeed) => void;

const TaskEditorHostContext = createContext<OpenTaskEditor | null>(null);
const TaskCreateHostContext = createContext<OpenTaskCreator | null>(null);

export const TaskEditorHostProvider = TaskEditorHostContext.Provider;
export const TaskCreateHostProvider = TaskCreateHostContext.Provider;

/** null outside the provider. */
export const useTaskEditorHost = (): OpenTaskEditor | null => useContext(TaskEditorHostContext);

/** null outside the provider. */
export const useTaskCreateHost = (): OpenTaskCreator | null => useContext(TaskCreateHostContext);
