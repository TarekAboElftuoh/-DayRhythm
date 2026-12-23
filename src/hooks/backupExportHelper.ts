import { applyEventOverlap, eventOverlapSnapshot } from '../engines/rhythm/eventOverlapPrefs';
import { sanitizeUiPrefs } from '../firebase/habitSanitizers';
import { dayTaskBackupFields, mergeDayTasksFromBackup } from '../components/dashboard/dayTaskBus';
import { sanitizeTravelState } from '../app/sanitizers';
import { keyDate } from '../utils/completedStore';
import type {
  CreativeActivityItem,
  DualStreaks,
  DynamicHabit,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  MemoryItem,
  PomodoroState,
  TravelState,
} from '../types/dayrhythm';
import type { OnePlusDeviceSettings } from '../firebase';

export { sanitizeSyncedPomodoro as sanitizeImportedPomodoro } from '../utils/waveOneSyncFields';

export const BACKUP_SCHEMA_VERSION = 3;

export interface BackupJsonExportParams {
  todayIso: string;
  lifeProfile: LifeProfile;
  medications: MedicationItem[];
  memories: MemoryItem[];
  creativeActivities: CreativeActivityItem[];
  habits: DynamicHabit[];
  hydrationHistory: HydrationDayLog[];
  streaks: DualStreaks;
  deviceSettings: OnePlusDeviceSettings;
  selectedLogoId: string;
  capsulePrefs: { orientation: 'horizontal' | 'vertical'; size: 'sm' | 'md' | 'lg' };
  travelState?: TravelState;
  completedOverrides?: Record<string, boolean>;
  pomodoro?: PomodoroState;
}

export function buildBackupJsonPayload(params: BackupJsonExportParams) {
  return {
    app: 'DayRhythm',
    version: BACKUP_SCHEMA_VERSION,
    exportedAtIso: new Date().toISOString(),
    lifeProfile: params.lifeProfile,
    medications: params.medications,
    memories: params.memories,
    creativeActivities: params.creativeActivities,
    habits: params.habits,
    hydrationHistory: params.hydrationHistory,
    streaks: params.streaks,
    deviceSettings: params.deviceSettings,
    ...(params.travelState ? { travelState: params.travelState } : {}),
    ...(params.completedOverrides ? { completedOverrides: params.completedOverrides } : {}),
    ...(params.pomodoro ? { pomodoro: params.pomodoro } : {}),
    uiPrefs: sanitizeUiPrefs({
      eventOverlap: eventOverlapSnapshot(),
      selectedLogoId: params.selectedLogoId,
      capsuleOrientation: params.capsulePrefs.orientation,
      capsuleSize: params.capsulePrefs.size,
    }),
    ...dayTaskBackupFields(),
  };
}

/** File backups use additive fields. V1 and V2 have no Pomodoro snapshot. */
export function readBackupJsonPayload(rawText: string): Record<string, unknown> | undefined {
  const raw: unknown = JSON.parse(rawText);
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !('app' in raw) || raw.app !== 'DayRhythm') return;
  return Object.fromEntries(Object.entries(raw));
}

export async function downloadBackupJsonFile(params: BackupJsonExportParams): Promise<boolean> {
  const payload = buildBackupJsonPayload(params);
  const fileName = `dayrhythm-backup-${params.todayIso}.json`;
  const jsonText = JSON.stringify(payload, null, 2);
  try {
    const native = (window as Window & {
      DayRhythmNative?: { exportBackupJson?: (name: string, text: string) => boolean | Promise<boolean> };
    }).DayRhythmNative;
    if (native) {
      if (typeof native.exportBackupJson === 'function') {
        return Boolean(await native.exportBackupJson(fileName, jsonText));
      }
      return false;
    }
    const blob = new Blob([jsonText], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
  } catch {
    return false;
  }
}

export function sanitizeImportedStreaks(raw: unknown, fallback: DualStreaks): DualStreaks {
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Partial<DualStreaks>;
  return {
    dailyCommitmentDays: Math.max(0, Math.min(3650, Number(obj.dailyCommitmentDays) || 0)),
    dailyCommitmentDoneToday: Boolean(obj.dailyCommitmentDoneToday),
    waterTargetDays: Math.max(0, Math.min(3650, Number(obj.waterTargetDays) || 0)),
    waterTargetDoneToday: Boolean(obj.waterTargetDoneToday),
  };
}

export function sanitizeImportedTravelState(
  raw: unknown,
  fallback?: TravelState,
): TravelState | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback;
  return sanitizeTravelState(raw as Partial<TravelState>);
}

export function sanitizeImportedCompletedOverrides(
  raw: unknown,
  fallback?: Record<string, boolean>,
): Record<string, boolean> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return fallback;
  const out: Record<string, boolean> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'boolean' && keyDate(key)) out[key] = value;
  }
  return out;
}

export function importDayTasksFromBackup(parsed: Record<string, unknown>): number {
  const prefs = sanitizeUiPrefs(parsed.uiPrefs);
  if (prefs?.eventOverlap) applyEventOverlap(prefs.eventOverlap, true);
  return mergeDayTasksFromBackup(parsed.dayTasks, parsed.dayTaskLists);
}
