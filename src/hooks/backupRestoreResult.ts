/** One restore result: the device, the account and the Drive copy all receive exactly this. */
import {
  type OnePlusDeviceSettings, sanitizeCreativeActivityItem, sanitizeDeviceSettings,
  sanitizeMemoryItem, sanitizeUiPrefs,
} from '../firebase';
import { sanitizeLifeProfile } from '../app/sanitizers';
import { getDateIsoInTimeZone } from '../engines/prayerEngine';
import type {
  CreativeActivityItem, DualStreaks, DynamicHabit, HydrationDayLog, LifeProfile, MedicationItem,
  MemoryItem, TravelState, UiPrefs,
} from '../types/dayrhythm';
import {
  sanitizeImportedCompletedOverrides, sanitizeImportedPomodoro,
  sanitizeImportedStreaks, sanitizeImportedTravelState,
} from './backupExportHelper';
import {
  addMissingById, replaceHabits, replaceMedications, restoreHabits, restoreHydration,
  restoreMedications, type RestoreMode,
} from './backupRestoreMerge';
import { unmatchedDosesToday } from './backupDoseHistory';

export interface RestoreLocalState {
  activeTimeZone: string;
  lifeProfile: LifeProfile;
  deviceSettings: OnePlusDeviceSettings;
  medications: MedicationItem[];
  memories: MemoryItem[];
  creativeActivities: CreativeActivityItem[];
  habits: DynamicHabit[];
  hydrationHistory: HydrationDayLog[];
  streaks: DualStreaks;
  travelState?: TravelState;
  completedOverrides?: Record<string, boolean>;
  selectedLogoId: string;
  capsulePrefs: { orientation: 'horizontal' | 'vertical'; size: 'sm' | 'md' | 'lg' };
}

const objects = <T,>(rows: unknown[]) =>
  rows.filter((r): r is Partial<T> => Boolean(r && typeof r === 'object'));

export function buildRestoreResult(
  parsed: Record<string, unknown>, local: RestoreLocalState, mode: RestoreMode,
) {
  const replace = mode === 'replace';
  const profile = replace && parsed.lifeProfile
    ? {
        ...sanitizeLifeProfile(parsed.lifeProfile as Partial<LifeProfile>),
        currentTimeZone: local.lifeProfile.currentTimeZone || local.activeTimeZone,
        currentLat: local.lifeProfile.currentLat,
        currentLng: local.lifeProfile.currentLng,
        currentCityName: local.lifeProfile.currentCityName,
        locationSource: local.lifeProfile.locationSource,
      }
    : undefined;
  const todayIso = getDateIsoInTimeZone(local.lifeProfile.currentTimeZone || local.activeTimeZone);

  const medications = !Array.isArray(parsed.medications) ? undefined
    : replace ? replaceMedications(local.medications, parsed.medications, todayIso)
      : restoreMedications(local.medications, parsed.medications, todayIso);
  const habits = !Array.isArray(parsed.habits) ? undefined
    : replace ? replaceHabits(local.habits, parsed.habits) : restoreHabits(local.habits, parsed.habits);

  const fileMemories = Array.isArray(parsed.memories)
    ? objects<MemoryItem>(parsed.memories).map((m) => sanitizeMemoryItem(m)) : undefined;
  const memories = fileMemories && (replace ? fileMemories : addMissingById(local.memories, fileMemories));
  const fileCreative = Array.isArray(parsed.creativeActivities)
    ? objects<CreativeActivityItem>(parsed.creativeActivities).map((a) => sanitizeCreativeActivityItem(a)) : undefined;
  const creativeActivities = fileCreative && (replace ? fileCreative : addMissingById(
    local.creativeActivities, fileCreative,
    (mine, theirs) => theirs.loggedDates.every((d) => mine.loggedDates.includes(d)) ? mine
      : { ...mine, loggedDates: [...new Set([...mine.loggedDates, ...theirs.loggedDates])].sort() },
  ));

  const fileDone = parsed.completedOverrides
    ? sanitizeImportedCompletedOverrides(parsed.completedOverrides) : undefined;
  // The account merges this map key by key, so a tick the file lacks must be sent as false.
  const completedOverrides = fileDone && (replace
    ? { ...Object.fromEntries(Object.keys(local.completedOverrides ?? {}).map((k) => [k, false])), ...fileDone }
    : { ...fileDone, ...local.completedOverrides });

  const uiPrefs: UiPrefs | undefined = replace && parsed.uiPrefs
    ? sanitizeUiPrefs(parsed.uiPrefs as Partial<UiPrefs>) : undefined;
  const removed = (before: Array<{ id: string }>, after?: Array<{ id: string }>) =>
    after ? before.filter((b) => !after.some((a) => a.id === b.id)).map((b) => b.id) : [];

  return {
    mode, todayIso, medications, habits, memories, creativeActivities, completedOverrides,
    lifeProfile: profile,
    deviceSettings: replace && parsed.deviceSettings
      ? sanitizeDeviceSettings(parsed.deviceSettings as Partial<OnePlusDeviceSettings>) : undefined,
    uiPrefs,
    capsulePrefs: uiPrefs && {
      orientation: uiPrefs.capsuleOrientation ?? local.capsulePrefs.orientation,
      size: uiPrefs.capsuleSize ?? local.capsulePrefs.size,
    },
    streaks: replace && parsed.streaks ? sanitizeImportedStreaks(parsed.streaks, local.streaks) : undefined,
    travelState: replace && parsed.travelState
      ? sanitizeImportedTravelState(parsed.travelState, local.travelState) : undefined,
    pomodoro: replace ? sanitizeImportedPomodoro(parsed.pomodoro) : undefined,
    hydrationHistory: Array.isArray(parsed.hydrationHistory)
      ? restoreHydration(local.hydrationHistory, parsed.hydrationHistory) : undefined,
    removedMedicationIds: replace ? removed(local.medications, medications) : [],
    removedHabitIds: replace ? removed(local.habits, habits) : [],
  };
}

export type RestoreResult = ReturnType<typeof buildRestoreResult>;

/** Says only what changed on this device; it never claims the cloud already has it. */
export function restoreSummaryAr(
  result: RestoreResult, local: RestoreLocalState, fileTasks: number, mergedTasks: number,
): string {
  const added = (before: Array<{ id: string }>, after: Array<{ id: string }>) =>
    after.filter((a) => !before.some((b) => b.id === a.id)).length;
  const parts: string[] = [];
  const replace = result.mode === 'replace';
  const list = (label: string, before: Array<{ id: string }>, after?: Array<{ id: string }>) => {
    if (after) parts.push(replace ? `${label}: ${after.length}` : `${label} جديدة: ${added(before, after)}`);
  };
  list('أدوية', local.medications, result.medications);
  list('عادات', local.habits, result.habits);
  list('ذاكرة', local.memories, result.memories);
  list('أنشطة', local.creativeActivities, result.creativeActivities);
  if (result.medications) {
    parts.push(replace ? 'مواعيد الأدوية من الملف مع بقاء سجل الجرعات' : 'دُمج سجل الجرعات دون تغيير المواعيد الحالية');
  }
  if (result.lifeProfile || result.deviceSettings) parts.push('الإعدادات من الملف');
  if (fileTasks > 0) parts.push(mergedTasks > 0 ? `مهام مدمجة: ${mergedTasks}` : 'لم تُدمج مهام من الملف');
  if (replace && unmatchedDosesToday(result.medications ?? [], result.todayIso) > 0) {
    parts.push('أُخذت اليوم جرعة بموعد قديم — راجع أدوية اليوم قبل أخذ أي جرعة');
  }
  return `${replace ? 'تم الاستبدال' : 'تم الدمج'} على هذا الجهاز — ${parts.join(' · ') || 'لا تغييرات'}`;
}
