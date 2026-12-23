/** Task list names and their saved copy, free of UI and Firestore so any layer can read them. */

export const DEFAULT_LISTS = ['عام'];
export const LS_LISTS = 'dr.dayTaskLists.v1';

export const normalizeListName = (name: string): string => name.trim().slice(0, 24);

export function cleanCustomLists(names: readonly unknown[]): string[] {
  const custom = names.filter((name): name is string => typeof name === 'string')
    .map(normalizeListName)
    .filter((name) => name && !DEFAULT_LISTS.includes(name));
  return [...new Set(custom)];
}

export function loadLists(): string[] {
  try {
    const raw = localStorage.getItem(LS_LISTS);
    const rows: unknown = raw ? JSON.parse(raw) : null;
    return cleanCustomLists(Array.isArray(rows) ? rows : []);
  } catch {
    return [];
  }
}
