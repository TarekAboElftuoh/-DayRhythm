import { createContext, useContext } from 'react';

/** Opens the full task editor over whatever is on screen, without switching tabs. */
export type OpenTaskEditor = (dayTaskId: string) => void;

const TaskEditorHostContext = createContext<OpenTaskEditor | null>(null);

export const TaskEditorHostProvider = TaskEditorHostContext.Provider;

/** null outside the provider. */
export const useTaskEditorHost = (): OpenTaskEditor | null => useContext(TaskEditorHostContext);
