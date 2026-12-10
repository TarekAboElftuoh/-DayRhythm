import { applyEventOverlap, eventOverlapSnapshot } from '../engines/rhythm/eventOverlapPrefs';
import { sanitizeUiPrefs } from '../firebase/habitSanitizers';
import { dayTaskBackupFields, mergeDayTasksFromBackup } from '../components/dashboard/dayTaskBus';
import type {
  CreativeActivityItem,
  DualStreaks,
  DynamicHabit,
  HydrationDayLog,
  LifeProfile,
  MedicationItem,
  MemoryItem,
} from '../types/dayrhythm';
import type { OnePlusDeviceSettings } from '../firebase';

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
}

export function buildBackupJsonPayload(params: BackupJsonExportParams) {
  return {
    app: 'DayRhythm',
    version: 1,
    exportedAtIso: new Date().toISOString(),
    lifeProfile: params.lifeProfile,
    medications: params.medications,
    memories: params.memories,
    creativeActivities: params.creativeActivities,
    habits: params.habits,
    hydrationHistory: params.hydrationHistory,
    streaks: params.streaks,
    deviceSettings: params.deviceSettings,
    uiPrefs: sanitizeUiPrefs({
      eventOverlap: eventOverlapSnapshot(),
      selectedLogoId: params.selectedLogoId,
      capsuleOrientation: params.capsulePrefs.orientation,
      capsuleSize: params.capsulePrefs.size,
    }),
    ...dayTaskBackupFields(),
  };
}

export function downloadBackupJsonFile(params: BackupJsonExportParams): boolean {
  const payload = buildBackupJsonPayload(params);
  try {
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `dayrhythm-backup-${params.todayIso}.json`;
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

export function importDayTasksFromBackup(parsed: Record<string, unknown>): number {
  const prefs = sanitizeUiPrefs(parsed.uiPrefs);
  if (prefs?.eventOverlap) applyEventOverlap(prefs.eventOverlap, true);
  return mergeDayTasksFromBackup(parsed.dayTasks, parsed.dayTaskLists);
}
