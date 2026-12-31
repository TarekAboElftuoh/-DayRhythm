import { keepCorruptCopy } from '../utils/corruptCopy';

/**
 * Drive backups are read as untrusted JSON. A row without an id cannot be matched or deleted later, and the
 * sanitizers would turn it into a placeholder item (or throw halfway through the restore), so it is dropped.
 */
const isRow = (row: unknown): row is object => Boolean(row) && typeof row === 'object' && !Array.isArray(row);

const hasText = (row: object, key: string): boolean => {
  const value: unknown = Reflect.get(row, key);
  return typeof value === 'string' && value.trim() !== '';
};

/** Readable rows of a list, or null when it must replace nothing: not a list, or only unreadable rows. */
export function backupRows<T>(raw: T[] | undefined, key = 'id'): T[] | null {
  if (!Array.isArray(raw)) return null;
  const rows = raw.filter((row) => isRow(row) && hasText(row, key));
  return raw.length > 0 && rows.length === 0 ? null : rows;
}

/** The water merge reads every day, so one unreadable day rejects the week. Old files lack date keys; it repairs those. */
export function backupWeek<T>(raw: T[] | undefined): T[] | null {
  if (!Array.isArray(raw) || raw.length !== 7) return null;
  return raw.every((day) => isRow(day) && Array.isArray(Reflect.get(day, 'slots'))) ? raw : null;
}

/** False when nothing was written, so a caller never stamps data that did not land. */
export function storeQuietly(key: string, value: string): boolean {
  try {
    keepCorruptCopy(key);
    localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}
