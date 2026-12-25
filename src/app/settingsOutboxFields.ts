/** How each user-owned synced field is split into separately pending entries for the settings outbox. */
import { sanitizeCreativeActivityItem } from '../firebase/creativeSanitizers';
import { mergeHydrationTodaySlots } from '../engines/hydration/hydrationSlotMerge';
import type { UserSettingsPayload } from '../services/cloudState/types';

export type Entries = Record<string, unknown>;

/**
 * profile: whole object pushed every time, so an unknown subkey may be a default and is never an edit.
 * map: per-key object. list: items by id, where a missing id can mean "deleted".
 * atomic: keys that only make sense together. water: cups merge by tap id.
 * Medications, habits, quiet mode and sunlight carry their own timestamps and write themselves back.
 */
export interface OutboxField {
  name: string;
  kind: 'profile' | 'map' | 'list' | 'atomic' | 'water';
  keys: readonly string[];
}

const field = (kind: OutboxField['kind'], name: string, ...rest: string[]): OutboxField => ({ name, kind, keys: [name, ...rest] });

export const OUTBOX_FIELDS: readonly OutboxField[] = [
  field('profile', 'lifeProfile'),
  field('profile', 'appSettings'),
  field('profile', 'deviceSettings'),
  field('map', 'uiPrefs'),
  field('map', 'completedOverrides'),
  field('map', 'specialFastDecisions'),
  field('list', 'memories'),
  field('list', 'creativeActivities'),
  field('atomic', 'fastingOverride', 'fastingOverrideDateKey'),
  field('atomic', 'travelState'),
  field('atomic', 'surfaceTheme'),
  field('atomic', 'adhanOverrideSilent'),
  field('atomic', 'sanctuaryOverrideUntilMs'),
  field('atomic', 'includeBiweeklyPcCleanup'),
  field('atomic', 'periodicRituals'),
  field('atomic', 'pomodoro'),
  field('water', 'cupsLogged', 'hydrationDateKey', 'targetCups', 'hydrationSlotOpIds',
    'hydrationRemovedOpIds', 'hydrationUpdatedAtMs', 'hydrationWeeklyCounts'),
];

const isObject = (v: unknown): v is Entries => Boolean(v) && typeof v === 'object' && !Array.isArray(v);

/**
 * Every save carries the whole object, so its keys must be told apart: settings, ticks and special-fast answers.
 * Not uiPrefs: its overlap map is replaced separately (saveCloudUserSettings).
 */
export const isKeyed = (f: OutboxField): boolean =>
  f.kind === 'profile' || (f.kind === 'map' && f.name !== 'uiPrefs');

/** The field's entries in a payload; undefined when the payload does not carry the field. */
export function readEntries(f: OutboxField, source: object): Entries | undefined {
  const raw = (source as Entries)[f.name];
  if (f.kind === 'profile' || f.kind === 'map') return isObject(raw) ? raw : undefined;
  if (f.kind === 'list') {
    if (!Array.isArray(raw)) return undefined;
    return Object.fromEntries(raw.filter((i) => isObject(i) && typeof i.id === 'string').map((i: Entries) => [i.id, i]));
  }
  if (raw === undefined) return undefined;
  const value: Entries = {};
  for (const key of f.keys) if ((source as Entries)[key] !== undefined) value[key] = (source as Entries)[key];
  return { value };
}

/** Payload keys holding `current` with the winning entries on top; a null list entry removes the item. */
export function writeEntries(f: OutboxField, current: object, wins: ReadonlyArray<[string, unknown]>): Entries {
  const raw = (current as Entries)[f.name];
  if (f.kind === 'atomic' || f.kind === 'water') return { ...(wins[0][1] as Entries) };
  if (f.kind !== 'list') return { [f.name]: { ...(raw as Entries | undefined), ...Object.fromEntries(wins) } };
  const pending = new Map(wins);
  const items = raw as Array<{ id: string }>;
  const kept = items.filter((i) => pending.get(i?.id) !== null)
    .map((i) => (pending.has(i?.id) ? pending.get(i.id) : i));
  const added = wins.filter(([id, value]) => value !== null && !items.some((i) => i?.id === id)).map(([, value]) => value);
  // New memories sit on top of their list, new activities at the end: same places the handlers use.
  return { [f.name]: f.name === 'memories' ? [...added, ...kept] : [...kept, ...added] };
}

/** `list` in the order of `like` when both hold the same items; otherwise as it is. */
export function inOrderOf(like: unknown, list: unknown): unknown {
  if (!Array.isArray(like) || !Array.isArray(list) || like.length !== list.length) return list;
  const byId = new Map(list.map((i: { id: string }) => [i.id, i]));
  const ordered = like.map((i: { id: string }) => byId.get(i.id));
  return ordered.includes(undefined) || byId.size !== list.length ? list : ordered;
}

const stable = (v: unknown): string => JSON.stringify(v, (_, x: unknown) =>
  x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.entries(x).sort()) : x) ?? '';

/** Raw cloud items and cleaned local ones must compare equal, or every untouched item looks edited. */
function comparable(f: OutboxField, v: unknown): unknown {
  if (f.kind !== 'list') return v;
  if (!isObject(v)) return null;
  if (f.name === 'creativeActivities') return sanitizeCreativeActivityItem(v);
  return { id: v.id, category: v.category ?? 'general', ruleText: String(v.ruleText ?? '').trim(), source: v.source ?? 'user' };
}

export const sameEntry = (f: OutboxField, a: unknown, b: unknown): boolean =>
  stable(comparable(f, a)) === stable(comparable(f, b));

/** Pending cups joined with the cloud's cups; null when the cloud already has them or moved to a later day. */
export function mergeWater(theirs: unknown, mine: unknown): Entries | null {
  const cloud = (theirs ?? {}) as UserSettingsPayload;
  const local = mine as UserSettingsPayload;
  const side = (s: UserSettingsPayload) => ({
    dateKey: s.hydrationDateKey ?? '', targetCups: s.targetCups ?? 0, cupsLogged: s.cupsLogged ?? 0,
    slotOpIds: s.hydrationSlotOpIds, removedOpIds: s.hydrationRemovedOpIds, updatedAtMs: s.hydrationUpdatedAtMs ?? 0,
  });
  if ((cloud.hydrationDateKey ?? '') > (local.hydrationDateKey ?? '')) return null;
  if (cloud.hydrationDateKey !== local.hydrationDateKey) return { ...local };
  const newerCloud = (cloud.hydrationUpdatedAtMs ?? 0) > (local.hydrationUpdatedAtMs ?? 0);
  const merged = mergeHydrationTodaySlots(side(local), side(cloud));
  const targetCups = newerCloud ? cloud.targetCups : local.targetCups;
  const cups = (ids?: string[]) => stable([...(ids ?? [])].filter(Boolean).sort());
  if (cups(merged.slotOpIds) === cups(cloud.hydrationSlotOpIds) && targetCups === cloud.targetCups) return null;
  return {
    ...local, targetCups, cupsLogged: merged.cupsLogged, hydrationSlotOpIds: merged.slotOpIds,
    hydrationRemovedOpIds: merged.removedOpIds, hydrationUpdatedAtMs: merged.updatedAtMs,
  };
}
