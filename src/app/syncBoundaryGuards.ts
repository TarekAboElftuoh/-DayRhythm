import type {
  CreativeActivityItem,
  DeletedWorkspaceSnapshot,
  DynamicHabit,
  MedicationItem,
  MemoryItem,
} from '../types/dayrhythm';
import type { SyncedRhythmPayload } from '../firebase/typesAndDefaults';

export type ExtendedRemotePayload = SyncedRhythmPayload & {
  medications?: MedicationItem[];
  creativeActivities?: CreativeActivityItem[];
  habits?: DynamicHabit[];
  memories?: MemoryItem[];
};

export interface RemoteSyncPayload {
  opId?: string;
  clientId?: string;
  timestampMs?: number;
  scope?: string;
  action?: string;
  undoSnapshot?: DeletedWorkspaceSnapshot;
  extra?: Record<string, unknown>;
}

export function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function toPlainRecord(value: unknown): Record<string, unknown> {
  return isPlainRecord(value) ? value : {};
}

export function readOptString(obj: unknown, key: string): string | undefined {
  if (!isPlainRecord(obj)) return undefined;
  const val = obj[key];
  return typeof val === 'string' ? val : undefined;
}

export function readOptNumber(obj: unknown, key: string): number | undefined {
  if (!isPlainRecord(obj)) return undefined;
  const val = obj[key];
  return typeof val === 'number' ? val : undefined;
}

export function readOptBoolean(obj: unknown, key: string): boolean | undefined {
  if (!isPlainRecord(obj)) return undefined;
  const val = obj[key];
  return typeof val === 'boolean' ? val : undefined;
}

export function isExtendedRemotePayload(value: unknown): value is ExtendedRemotePayload {
  return isPlainRecord(value);
}

export function isRemoteSyncPayload(value: unknown): value is RemoteSyncPayload {
  return isPlainRecord(value);
}
