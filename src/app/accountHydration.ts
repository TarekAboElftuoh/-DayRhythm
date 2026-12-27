import type { MutableRefObject } from 'react';
import { noteKnownSettings } from './settingsOutbox';

type Fields = Record<string, unknown>;
type Apply = (fields: Fields) => void;

const fieldGroups: readonly (readonly string[])[] = [
  ['medications', 'deletedMedicationIds', 'medicationsUpdatedAt'],
  ['habits', 'deletedHabitIds', 'habitsUpdatedAt'],
  ['quietMode', 'quietUntilTs', 'quietModeUpdatedAt'],
  ['hydrationDateKey', 'cupsLogged', 'targetCups', 'hydrationSlotOpIds',
    'hydrationRemovedOpIds', 'hydrationUpdatedAtMs', 'hydrationWeeklyCounts'],
  ['fastingOverride', 'fastingOverrideDateKey'],
  ['completedOverrides', 'completedOverrideDates'],
  ['sunlightSettings', 'sunlightSettingsUpdatedAt'],
];

const metadata = new Set(['updatedAtMs', 'updatedAt', 'originClientId', 'changedSettingKeys', 'fieldUpdatedAtMs',
  'syncSignal', 'lastDismissSignal', 'dismissedKeys']);

const fieldVersions: Readonly<Record<string, string>> = {
  medications: 'medicationsUpdatedAt', deletedMedicationIds: 'medicationsUpdatedAt',
  habits: 'habitsUpdatedAt', deletedHabitIds: 'habitsUpdatedAt',
  quietMode: 'quietModeUpdatedAt', quietUntilTs: 'quietModeUpdatedAt',
  cupsLogged: 'hydrationUpdatedAtMs', hydrationSlotOpIds: 'hydrationUpdatedAtMs',
  hydrationRemovedOpIds: 'hydrationUpdatedAtMs', hydrationDateKey: 'hydrationUpdatedAtMs',
  sunlightSettings: 'sunlightSettingsUpdatedAt',
};

function timestamp(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

export class AccountHydration {
  ready = false;
  private baselineApplied = false;
  private readonly driveFallback: Array<() => void> = [];
  private readonly pending: Array<() => void> = [];
  private readonly versions = new Map<string, number>();
  private readonly values = new Map<string, unknown>();
  private readonly entityFields = new Set<string>();
  private readonly peerSnapshots = new Map<string, Fields>();

  constructor(readonly uid: string) {}

  afterBaseline(update: () => void): void {
    if (this.ready) update();
    else this.pending.push(update);
  }

  applyBaseline(fields: Fields, apply: Apply): void {
    if (this.ready) return;
    if (!this.baselineApplied) {
      this.applyFields(fields, apply);
      this.baselineApplied = true;
    }
    while (this.pending.length > 0) {
      this.pending[0]();
      this.pending.shift();
    }
    while (this.driveFallback.length > 0) {
      this.driveFallback[0]();
      this.driveFallback.shift();
    }
    this.ready = true;
  }

  applyFields(fields: Fields, apply: Apply): void {
    if (!Object.keys(fields).length) return;
    apply(fields);
    for (const [key, value] of Object.entries(fields)) {
      if (value === undefined) continue;
      this.values.set(key, value);
      this.versions.set(key, Math.max(this.version(fields, key), this.versions.get(key) ?? 0));
    }
    noteKnownSettings(this.uid, fields);
  }

  private version(fields: Fields, key: string): number {
    const map = fields.fieldUpdatedAtMs;
    const recorded = map && typeof map === 'object' ? Object.getOwnPropertyDescriptor(map, key)?.value : undefined;
    return timestamp(fields[fieldVersions[key]]) || timestamp(recorded) || timestamp(fields.updatedAtMs);
  }

  firestore(fields: Fields, apply: Apply): void {
    this.afterBaseline(() => {
      const changes: Fields = {};
      for (const [key, value] of Object.entries(fields)) {
        if (metadata.has(key) || value === undefined) continue;
        const version = this.version(fields, key);
        // Medications and habits merge entry by entry, so an older list still reaches the merge.
        const mergeable = key === 'medications' || key === 'habits';
        if (!mergeable && version < (this.versions.get(key) ?? 0)) continue;
        if (!mergeable && this.entityFields.has(key) && version <= (this.versions.get(key) ?? 0)) continue;
        if (JSON.stringify(value) !== JSON.stringify(this.values.get(key))) changes[key] = value;
      }
      if (Object.keys(changes).length) this.applyChanges(fields, changes, apply);
    });
  }

  legacy(fields: Fields, sender: string, apply: Apply, isCurrent = () => true): void {
    this.afterBaseline(() => {
      if (!isCurrent()) return;
      const prior = this.peerSnapshots.get(sender);
      const changedKeys = fields.changedSettingKeys;
      const explicit = Array.isArray(changedKeys) ? new Set<unknown>(changedKeys) : null;
      const changes: Fields = {};
      for (const [key, value] of Object.entries(fields)) {
        if (metadata.has(key) || value === undefined) continue;
        const previousVersion = this.versions.get(key) ?? 0;
        const version = this.version(fields, key);
        const fieldVersion = timestamp(fields[fieldVersions[key]]);
        if (this.values.has(key) || this.entityFields.has(key)) {
          const proven = explicit ? explicit.has(key) : fieldVersion > previousVersion ||
            (prior && key in prior && JSON.stringify(prior[key]) !== JSON.stringify(value) && !Array.isArray(value));
          const mergeable = (key === 'medications' || key === 'habits') && fieldVersion > 0 && (!explicit || explicit.has(key)) &&
            JSON.stringify(value) !== JSON.stringify(this.values.get(key));
          if (!mergeable && (!proven || version <= previousVersion)) continue;
        } else if (explicit && !explicit.has(key)) continue;
        changes[key] = value;
      }
      if (Object.keys(changes).length) this.applyChanges(fields, changes, apply);
      this.peerSnapshots.set(sender, fields);
    });
  }

  private applyChanges(fields: Fields, changes: Fields, apply: Apply): void {
    if (!Object.keys(changes).length) return;
    const related: Fields = {};
    for (const group of fieldGroups) {
      if (!group.some((key) => key in changes)) continue;
      for (const key of group) {
        if (fields[key] !== undefined && this.version(fields, key) >= (this.versions.get(key) ?? 0)) {
          related[key] = fields[key];
        }
      }
    }
    if ('medications' in changes) {
      for (const key of ['medicationsUpdatedAt', 'deletedMedicationIds']) {
        if (fields[key] !== undefined) related[key] = fields[key];
      }
    }
    if ('habits' in changes) {
      for (const key of ['habitsUpdatedAt', 'deletedHabitIds']) {
        if (fields[key] !== undefined) related[key] = fields[key];
      }
    }
    const envelope = { updatedAtMs: fields.updatedAtMs, fieldUpdatedAtMs: fields.fieldUpdatedAtMs };
    this.applyFields({ ...changes, ...envelope }, (patch) => apply({ ...related, ...patch }));
  }

  entity(id: string, version: number, apply: () => boolean): void {
    this.afterBaseline(() => {
      const [kind, setting] = id.split(':', 2);
      const lists: Readonly<Record<string, string>> = {
        habit: 'habits', med: 'medications', memory: 'memories',
        completion: 'completedOverrides', timer: 'pomodoro', travel: 'travelState',
      };
      const field = kind === 'setting' ? setting : lists[kind];
      if (kind !== 'med' && kind !== 'habit' && field && this.values.has(field) && version < (this.versions.get(field) ?? 0)) {
        if (kind === 'setting' || (fieldVersions[field] && this.values.has(fieldVersions[field]))) return;
      }
      if (!apply() || !field) return;
      this.entityFields.add(field);
      this.versions.set(field, Math.max(version, this.versions.get(field) ?? 0));
    });
  }

  drive<T extends object>(backup: T, apply: (backup: T) => void): void {
    const restore = () => {
      const filtered = { ...backup };
      for (const key of Object.keys(filtered)) {
        if ((this.values.has(key) || this.entityFields.has(key)) && key !== 'hydrationHistory') {
          Reflect.deleteProperty(filtered, key);
        }
      }
      apply(filtered);
    };
    if (this.ready) restore();
    else this.driveFallback.push(restore);
  }
}

export type AccountHydrationRef = MutableRefObject<AccountHydration | null>;

export function transitionAccount(ref: AccountHydrationRef, uid: string | null, reset: () => void): void {
  if ((ref.current?.uid ?? null) === uid) return;
  ref.current = uid ? new AccountHydration(uid) : null;
  reset();
}

export const accountCacheId = (uid: string): string => `account_cache:${uid}`;
