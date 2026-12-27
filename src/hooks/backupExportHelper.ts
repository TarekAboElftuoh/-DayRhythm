import { applyEventOverlap, eventOverlapSnapshot } from '../engines/rhythm/eventOverlapPrefs';
import { sanitizeUiPrefs } from '../firebase/habitSanitizers';
import { dayTaskBackupFields, mergeDayTasksFromBackup } from '../components/dashboard/dayTaskBus';
import { sanitizeTravelState } from '../app/sanitizers';
import { keyDate } from '../utils/completedStore';
import { saveJsonFile } from '../utils/saveJsonFile';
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

export type BackupFileCheck =
  | { ok: true; payload: Record<string, unknown>; version: number }
  | { ok: false; reasonAr: string };

const INVALID_FILE_AR = 'الملف غير صالح — تأكد أنه ملف نسخة احتياطية مُصدّر من «إيقاع اليوم».';

/** File backups use additive fields. V1 and V2 have no Pomodoro snapshot; no version means V1. */
export function checkBackupFile(rawText: string): BackupFileCheck {
  let raw: unknown;
  try { raw = JSON.parse(rawText); } catch {
    return { ok: false, reasonAr: 'تعذر قراءة ملف JSON — تأكد أن الملف سليم وغير تالف.' };
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !('app' in raw) || raw.app !== 'DayRhythm') {
    return { ok: false, reasonAr: INVALID_FILE_AR };
  }
  const payload: Record<string, unknown> = Object.fromEntries(Object.entries(raw));
  if (payload.kind === 'raw-recovery') {
    return { ok: false, reasonAr: 'هذا ملف تصدير من شاشة الأعطال — لا يمكن استرجاعه من هنا، احتفظ به للدعم.' };
  }
  const version = payload.version ?? 1;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, reasonAr: INVALID_FILE_AR };
  }
  if (version > BACKUP_SCHEMA_VERSION) {
    return { ok: false, reasonAr: 'النسخة من إصدار أحدث من التطبيق — حدّث التطبيق ثم أعد الاسترجاع.' };
  }
  return { ok: true, payload, version };
}

export async function downloadBackupJsonFile(params: BackupJsonExportParams): Promise<boolean> {
  const payload = buildBackupJsonPayload(params);
  return saveJsonFile(`dayrhythm-backup-${params.todayIso}.json`, JSON.stringify(payload, null, 2));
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
