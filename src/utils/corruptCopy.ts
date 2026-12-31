/**
 * A save cut short leaves text that cannot be parsed. Loaders fall back to empty, so the next write would
 * destroy it: keep one copy first. Writes happen only while another write is already happening.
 */
export const CORRUPT_COPY_PREFIX = 'dayrhythm_corrupt_v1:';

/** Literals: the modules owning these keys import this one. */
const STATE_KEY = 'dayrhythm_state_v3';
/** Lists whose missing items count as deletes when synced. */
const SYNCED_LIST_KEYS = ['dayrhythm_memories_v1', 'dayrhythm_creative_v1'];

function isUnreadable(raw: string | null): raw is string {
  if (!raw || (raw[0] !== '[' && raw[0] !== '{')) return false;
  try {
    JSON.parse(raw);
    return false;
  } catch {
    return true;
  }
}

/** Objects only: a sanitizer turns any other row into a placeholder item the user never made. */
export const storedRows = (rows: unknown[]): object[] =>
  rows.filter((row): row is object => Boolean(row) && typeof row === 'object' && !Array.isArray(row));

export function hasUnreadableSyncedList(): boolean {
  try {
    return SYNCED_LIST_KEYS.some((key) => isUnreadable(localStorage.getItem(key)));
  } catch {
    return false;
  }
}

/** After a list is replaced this device no longer holds the whole list, until the account is applied again. */
function revokeListOwnership(): void {
  const bundle = JSON.parse(localStorage.getItem(STATE_KEY) ?? 'null') as Record<string, unknown> | null;
  if (!bundle?.listsOwnerUid) return;
  delete bundle.listsOwnerUid;
  localStorage.setItem(STATE_KEY, JSON.stringify(bundle));
}

/** Each safety step stands alone: one failing must not skip the other. */
function quietly(step: () => void): void {
  try {
    step();
  } catch {
    // corrupt bundle or no room: the new value still has to be saved
  }
}

/** Call right before overwriting `key`. The first copy wins. */
export function keepCorruptCopy(key: string): void {
  quietly(() => {
    const raw = localStorage.getItem(key);
    if (!isUnreadable(raw)) return;
    if (SYNCED_LIST_KEYS.includes(key)) quietly(revokeListOwnership);
    if (localStorage.getItem(CORRUPT_COPY_PREFIX + key) === null) localStorage.setItem(CORRUPT_COPY_PREFIX + key, raw);
  });
}
