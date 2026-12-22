/**
 * Settings edited before the account loaded (offline launch), kept on disk per changed subkey until
 * the cloud confirms them. `known` is the last settings this device saw, so defaults are never "edits".
 */
import type { UserSettingsPayload } from '../services/cloudState/types';

const FIELDS = ['lifeProfile', 'appSettings', 'deviceSettings'] as const;
type Field = typeof FIELDS[number];
type Group = Record<string, unknown>;
interface Edit { base: unknown; value: unknown; at: number }
interface Box { known: Partial<Record<Field, Group>>; edits: Partial<Record<Field, Record<string, Edit>>> }

/** Location follows the device, not the user's last edit. */
const DEVICE_KEYS = new Set(['currentLat', 'currentLng', 'currentCityName', 'currentTimeZone']);
const storageKey = (uid: string) => `dayrhythm_settings_outbox_v1:${uid}`;

const stable = (v: unknown): string => JSON.stringify(v, (_, x: unknown) =>
  x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x) ?? '';

function load(uid: string): Box {
  try {
    const raw = JSON.parse(localStorage.getItem(storageKey(uid)) ?? 'null') as Box | null;
    if (raw?.known && raw.edits) return raw;
  } catch { /* ignore */ }
  return { known: {}, edits: {} };
}

function save(uid: string, box: Box): void {
  try { localStorage.setItem(storageKey(uid), JSON.stringify(box)); } catch { /* ignore */ }
}

const groupOf = (source: object, field: Field): Group | undefined =>
  (source as Partial<Record<Field, Group>>)[field];

export function noteKnownSettings(uid: string, fields: object): void {
  if (!FIELDS.some((f) => groupOf(fields, f))) return;
  const box = load(uid);
  for (const f of FIELDS) {
    const group = groupOf(fields, f);
    if (group) box.known[f] = { ...box.known[f], ...group };
  }
  save(uid, box);
}

/** A cached copy gives a starting point to a device that has not recorded one yet. */
export function seedKnownSettings(uid: string, cached: object): void {
  const box = load(uid);
  for (const f of FIELDS) {
    const group = groupOf(cached, f);
    if (group && !box.known[f]) box.known[f] = { ...group };
  }
  save(uid, box);
}

export function recordSettingsEdit(uid: string, patch: Partial<UserSettingsPayload>, at = Date.now()): void {
  const box = load(uid);
  for (const f of FIELDS) {
    const group = groupOf(patch, f);
    const known = box.known[f];
    if (!group || !known) continue;
    const edits = box.edits[f] ?? {};
    for (const [key, value] of Object.entries(group)) {
      if (value === undefined || DEVICE_KEYS.has(key)) continue;
      const prior = edits[key];
      const base = prior ? prior.base : known[key];
      if (stable(value) === stable(base)) delete edits[key];
      else if (!prior || stable(value) !== stable(prior.value)) edits[key] = { base, value, at };
    }
    box.edits[f] = edits;
  }
  save(uid, box);
}

/**
 * Cloud settings with the pending edits on top. An edit wins while the cloud still holds its starting
 * value, or when it is newer than the cloud's change. `fields` lists what must be written back.
 */
export function overlaySettingsOutbox<T extends object>(uid: string, cloud: T): { data: T; fields: Field[] } {
  const box = load(uid);
  const meta = cloud as { updatedAtMs?: number; fieldUpdatedAtMs?: Record<string, number> };
  const data: Record<string, unknown> = { ...cloud as Record<string, unknown> };
  const fields: Field[] = [];
  const versions: Record<string, number> = {};
  for (const f of FIELDS) {
    const current = groupOf(cloud, f);
    const cloudAt = meta.fieldUpdatedAtMs?.[f] ?? meta.updatedAtMs ?? 0;
    const wins = Object.entries(box.edits[f] ?? {}).filter(([key, edit]) => {
      const theirs = current?.[key];
      if (stable(theirs) === stable(edit.value)) return false;
      return stable(theirs) === stable(edit.base) || (edit.base !== undefined && edit.at > cloudAt);
    });
    if (!wins.length) continue;
    data[f] = { ...current, ...Object.fromEntries(wins.map(([key, edit]) => [key, edit.value])) };
    versions[f] = Math.max(cloudAt + 1, ...wins.map(([, edit]) => edit.at));
    fields.push(f);
  }
  if (fields.length) data.fieldUpdatedAtMs = { ...meta.fieldUpdatedAtMs, ...versions };
  return { data: data as T, fields };
}

/** Drops edits a server read shows are settled: already in the cloud, or beaten by a newer change. */
export function pruneSettingsOutbox(uid: string, cloud: object): void {
  const winners = overlaySettingsOutbox(uid, cloud);
  const box = load(uid);
  for (const f of FIELDS) {
    const current = groupOf(cloud, f);
    for (const [key, edit] of Object.entries(box.edits[f] ?? {})) {
      const stillWins = winners.fields.includes(f) && stable(groupOf(winners.data, f)?.[key]) === stable(edit.value)
        && stable(current?.[key]) !== stable(edit.value);
      if (!stillWins) delete box.edits[f]?.[key];
    }
  }
  save(uid, box);
}

/** A confirmed cloud write: forget the edits it carried, unless a newer value replaced them. */
export function confirmSettingsWrite(uid: string, written: object): void {
  const box = load(uid);
  for (const f of FIELDS) {
    const group = groupOf(written, f);
    if (!group) continue;
    for (const [key, edit] of Object.entries(box.edits[f] ?? {})) {
      if (stable(group[key]) === stable(edit.value)) delete box.edits[f]?.[key];
    }
  }
  save(uid, box);
  noteKnownSettings(uid, written);
}
