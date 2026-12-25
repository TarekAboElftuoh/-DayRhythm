/** Turns a save that may have waited into one that keeps what other devices wrote meanwhile. */
import { cloudTime, DEVICE_KEYS, load, overlay, winningEdits, type CloudMeta } from './settingsOutbox';
import { inOrderOf, isKeyed, OUTBOX_FIELDS, readEntries, sameEntry, type Entries, type OutboxField } from './settingsOutboxFields';

/** Saved whole although only part of it changed, so writing it blindly would undo another device's change. */
const isShared = (f: OutboxField): boolean => f.kind === 'list' || f.kind === 'water' || isKeyed(f);
export const hasSharedFields = (batch: object): boolean =>
  OUTBOX_FIELDS.some((f) => isShared(f) && (batch as Entries)[f.name] !== undefined);

/**
 * A batch about to be written over `cloud`. Lists and water become the cloud's own plus the pending edits.
 * Settings, ticks and special-fast answers shrink to what this device changed: the write merges them key by key.
 */
export function rebaseOnCloud<T extends object>(uid: string, batch: T, cloud: object): T {
  const next: Entries = { ...batch as Entries };
  const versions: Record<string, number> = { ...(batch as CloudMeta).fieldUpdatedAtMs };
  const box = load(uid);
  for (const f of OUTBOX_FIELDS) {
    const theirs = readEntries(f, cloud);
    if (!isShared(f) || next[f.name] === undefined || !theirs) continue;
    if (isKeyed(f)) {
      if (f.kind === 'profile' && !box.known[f.name]) continue; // edits were not tracked yet: the whole object is all there is
      const wins = Object.fromEntries(winningEdits(box, f, cloud));
      const changed = Object.entries(next[f.name] as Entries).flatMap(([key, value]) => {
        if (key in wins) return [[key, wins[key]]];
        // Location follows the device and is never an edit; a key the cloud lacks can overwrite nothing.
        const send = theirs[key] === undefined || (DEVICE_KEYS.has(key) && !sameEntry(f, value, theirs[key]));
        return send && value !== undefined ? [[key, value]] : [];
      });
      delete next[f.name];
      const stamp = Math.max(cloudTime(f, cloud) + 1, versions[f.name] ?? 0);
      delete versions[f.name];
      if (f.name === 'completedOverrides') {
        const dates = Object.entries((next.completedOverrideDates ?? {}) as Entries);
        next.completedOverrideDates = Object.fromEntries(dates.filter(([key]) => changed.some(([sent]) => sent === key)));
      }
      if (!changed.length) continue;
      next[f.name] = Object.fromEntries(changed);
      versions[f.name] = stamp;
      continue;
    }
    const { data, fields } = overlay(uid, cloud as Entries, [f]);
    for (const key of f.keys) {
      const mine = next[key];
      delete next[key];
      delete versions[key];
      if (!fields.includes(key)) continue;
      next[key] = inOrderOf(mine, data[key]);
      versions[key] = (data as CloudMeta).fieldUpdatedAtMs?.[key] ?? 0;
    }
  }
  return { ...next, fieldUpdatedAtMs: versions } as unknown as T;
}
