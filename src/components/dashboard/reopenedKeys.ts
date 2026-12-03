/**
 * Items restored from المنتهي. 'pending' until the item is seen open (a Google reopen waits for its
 * confirm), then 'open'; once seen finished again the key is forgotten so the item leaves the day.
 */
export type ReopenedKeys = Record<string, 'pending' | 'open'>;

export interface ReopenedSource {
  key: string;
  finished: boolean;
}

/** Next state for the items on screen; the same object when nothing changed. Missing items keep their key. */
export function advanceReopenedKeys(keys: ReopenedKeys, items: ReopenedSource[]): ReopenedKeys {
  let next = keys;
  for (const key of Object.keys(keys)) {
    const seen = items.filter((i) => i.key === key);
    if (seen.length === 0) continue;
    const finished = seen.some((i) => i.finished);
    if (finished === (keys[key] === 'pending')) continue;
    if (next === keys) next = { ...keys };
    if (finished) delete next[key];
    else next[key] = 'open';
  }
  return next;
}
