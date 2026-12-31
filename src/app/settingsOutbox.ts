/**
 * Edits the cloud has not confirmed yet, kept on disk per changed entry (subkey, list item or value) so
 * they survive retries and restarts. `known` is the last copy this device saw, so defaults are never "edits".
 */
import type { UserSettingsPayload } from '../services/cloudState/types';
import { STORAGE_KEY } from '../utils/appHelpers/storage';
import { hasUnreadableSyncedList } from '../utils/corruptCopy';
import { isKeyed, mergeWater, OUTBOX_FIELDS, readEntries, sameEntry, writeEntries, type Entries, type OutboxField } from './settingsOutboxFields';

/** `value: null` marks a deleted list item. */
interface Edit { base: unknown; value: unknown; at: number }
export interface Box { known: Partial<Record<string, Entries>>; edits: Partial<Record<string, Record<string, Edit>>> }

/** Location follows the device, not the user's last edit. */
export const DEVICE_KEYS = new Set(['currentLat', 'currentLng', 'currentCityName', 'currentTimeZone']);
export const OUTBOX_KEY_PREFIX = 'dayrhythm_settings_outbox_v1:';
const storageKey = (uid: string) => OUTBOX_KEY_PREFIX + uid;

export function load(uid: string): Box {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(uid)) ?? 'null') as Box | null;
    if (raw?.known && raw.edits) return raw;
  } catch { /* ignore */ }
  return { known: {}, edits: {} };
}

function save(uid: string, box: Box): void {
  try { localStorage.setItem(storageKey(uid), JSON.stringify(box)); } catch { /* ignore */ }
}

/**
 * Whose lists this device holds. Only there does a missing item mean "deleted": after an account switch the
 * lists are empty defaults. Kept in the state bundle because signing out or switching clears that bundle.
 */
function readBundle(): Entries {
  try { return (JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') ?? {}) as Entries; } catch { return {}; }
}
const ownsLists = (uid: string): boolean => readBundle().listsOwnerUid === uid;
/** An unreadable list is not an emptied one, so nothing missing from it counts as deleted. */
export const hasAppliedLists = (uid: string): boolean => ownsLists(uid) && !hasUnreadableSyncedList();
export function markListsApplied(uid: string): void {
  if (ownsLists(uid)) return;
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readBundle(), listsOwnerUid: uid })); } catch { /* ignore */ }
}

export function noteKnownSettings(uid: string, fields: object): void {
  const box = load(uid);
  let changed = false;
  for (const f of OUTBOX_FIELDS) {
    const entries = readEntries(f, fields);
    if (!entries) continue;
    // Lists and the pruned completion map arrive whole, so a removed entry must leave `known` too.
    const whole = f.kind === 'list' || f.name === 'completedOverrides';
    box.known[f.name] = whole ? entries : { ...box.known[f.name], ...entries };
    changed = true;
  }
  if (changed) save(uid, box);
}

/** A cached copy gives a starting point to a device that has not recorded one yet. */
export function seedKnownSettings(uid: string, cached: object): void {
  const box = load(uid);
  for (const f of OUTBOX_FIELDS) {
    const entries = readEntries(f, cached);
    if (entries && !box.known[f.name]) box.known[f.name] = { ...entries };
  }
  save(uid, box);
}

/** One list item arrived by live sync (null: removed), so a later local delete of it is recognised as one. */
export function noteKnownListItem(uid: string, name: 'memories' | 'creativeActivities', id: string, item: unknown): void {
  const box = load(uid);
  const known = box.known[name];
  if (!known) return;
  if (item === null) delete known[id];
  else known[id] = item;
  save(uid, box);
}

/** `listsLoaded` false: local lists may still be defaults, so an item missing from them is not a delete. */
export function recordSettingsEdit(
  uid: string, patch: Partial<UserSettingsPayload>, at = Date.now(), listsLoaded = true
): void {
  const box = load(uid);
  let changed = false;
  for (const f of OUTBOX_FIELDS) {
    const next = readEntries(f, patch);
    const known = box.known[f.name];
    if (!next || (!known && f.kind === 'profile')) continue;
    const edits = box.edits[f.name] ?? {};
    const entries = Object.entries(next);
    if (f.kind === 'list' && listsLoaded) {
      for (const id of Object.keys({ ...known, ...edits })) if (!(id in next)) entries.push([id, null]);
    }
    for (const [key, value] of entries) {
      if (value === undefined || DEVICE_KEYS.has(key)) continue;
      const prior = edits[key];
      const base = prior ? prior.base : known?.[key];
      // Changed back: it stays pending, because the first version may already be on its way to the cloud.
      if (sameEntry(f, value, base) && !((f.kind === 'list' || isKeyed(f)) && prior)) delete edits[key];
      else if (!prior || !sameEntry(f, value, prior.value)) edits[key] = { base, value, at };
    }
    box.edits[f.name] = edits;
    changed = true;
  }
  if (changed) save(uid, box);
}

export interface CloudMeta { updatedAtMs?: number; fieldUpdatedAtMs?: Record<string, number> }
export const cloudTime = (f: OutboxField, cloud: object): number => {
  const meta = cloud as CloudMeta;
  return meta.fieldUpdatedAtMs?.[f.name] ?? meta.updatedAtMs ?? 0;
};

/**
 * An edit wins while the cloud still holds its starting value, or when it is newer than the cloud's change.
 * A list the cloud lacks entirely is seeded whole from this device instead (accountSeed).
 */
export function winningEdits(box: Box, f: OutboxField, cloud: object): Array<[string, unknown]> {
  const current = readEntries(f, cloud);
  if (f.kind === 'list' && !current) return [];
  const cloudAt = cloudTime(f, cloud);
  return Object.entries(box.edits[f.name] ?? {}).flatMap(([key, edit]): Array<[string, unknown]> => {
    const theirs = current?.[key];
    if (f.kind === 'water') {
      const merged = mergeWater(theirs, edit.value);
      return merged ? [[key, merged]] : [];
    }
    if (sameEntry(f, theirs, edit.value)) return [];
    const timed = f.kind !== 'profile' || edit.base !== undefined;
    return sameEntry(f, theirs, edit.base) || (timed && edit.at > cloudAt) ? [[key, edit.value]] : [];
  });
}

export function overlay<T extends object>(uid: string, cloud: T, only: readonly OutboxField[]): { data: T; fields: string[] } {
  const box = load(uid);
  const data: Entries = { ...cloud as Entries };
  const fields: string[] = [];
  const versions: Record<string, number> = {};
  for (const f of only) {
    const wins = winningEdits(box, f, cloud);
    if (!wins.length) continue;
    const written = writeEntries(f, cloud, wins);
    Object.assign(data, written);
    const version = Math.max(cloudTime(f, cloud) + 1, ...wins.map(([key]) => box.edits[f.name]?.[key]?.at ?? 0));
    for (const key of Object.keys(written)) {
      versions[key] = version;
      fields.push(key);
    }
  }
  if (fields.length) data.fieldUpdatedAtMs = { ...(cloud as CloudMeta).fieldUpdatedAtMs, ...versions };
  return { data: data as T, fields };
}

/** Cloud settings with the pending edits on top. `fields` lists the payload keys to write back. */
export function overlaySettingsOutbox<T extends object>(uid: string, cloud: T): { data: T; fields: string[] } {
  return overlay(uid, cloud, OUTBOX_FIELDS);
}

/** Keeps pending list items, settings, ticks and today's fasting choice when another copy of those same fields is applied. */
export function keepPendingEdits<T extends object>(uid: string | undefined, remote: T): T {
  if (!uid) return remote;
  const meta = remote as CloudMeta;
  const present = OUTBOX_FIELDS.filter((f) => (remote as Entries)[f.name] !== undefined && (f.kind === 'list' ||
    // A live single-setting message has no time: it is newer than what this device last saw.
    ((isKeyed(f) || f.name === 'fastingOverride') && Boolean(meta.updatedAtMs ?? meta.fieldUpdatedAtMs?.[f.name]))));
  if (!present.length) return remote;
  const { data, fields } = overlay(uid, remote, present);
  return fields.length ? data : remote;
}

/** Removes what the outbox already merged from a queued patch: resending it whole would undo other devices' edits. */
export function withoutOutboxFields(
  patch: Partial<UserSettingsPayload>, cloud: object, sent: readonly string[]
): Partial<UserSettingsPayload> {
  const next: Entries = { ...patch };
  for (const f of OUTBOX_FIELDS) {
    if (!readEntries(f, cloud) && !sent.includes(f.name)) continue;
    for (const key of f.keys) delete next[key];
  }
  return next as Partial<UserSettingsPayload>;
}

/** Drops edits a server read shows are settled: already in the cloud, or beaten by a newer change. */
export function pruneSettingsOutbox(uid: string, cloud: object): void {
  const box = load(uid);
  for (const f of OUTBOX_FIELDS) {
    if (f.kind === 'list' && !readEntries(f, cloud)) continue;
    const winners = new Set(winningEdits(box, f, cloud).map(([key]) => key));
    for (const key of Object.keys(box.edits[f.name] ?? {})) {
      if (!winners.has(key)) delete box.edits[f.name]?.[key];
    }
  }
  save(uid, box);
}

/** A confirmed cloud write: forget the edits it carried, unless a newer value replaced them. */
export function confirmSettingsWrite(uid: string, written: object): void {
  const box = load(uid);
  const rest: Entries = { ...written as Entries };
  for (const f of OUTBOX_FIELDS) {
    const entries = readEntries(f, written);
    if (!entries) continue;
    // The cloud may hold more than this batch did: only the confirmed entries change what is known.
    const known = f.kind === 'list' || isKeyed(f) ? box.known[f.name] : undefined;
    if (known) delete rest[f.name];
    for (const [key, edit] of Object.entries(box.edits[f.name] ?? {})) {
      const settled = f.kind === 'water'
        ? !mergeWater(entries[key], edit.value)
        : sameEntry(f, entries[key], edit.value);
      if (!settled) continue;
      delete box.edits[f.name]?.[key];
      if (known && f.kind === 'list' && edit.value === null) delete known[key];
      else if (known) known[key] = edit.value;
    }
  }
  save(uid, box);
  noteKnownSettings(uid, rest);
}
