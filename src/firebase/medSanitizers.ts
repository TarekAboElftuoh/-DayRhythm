import { initializeApp, getApps } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  indexedDBLocalPersistence,
  setPersistence,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  deleteField,
  disableNetwork,
  doc,
  enableNetwork,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  initializeFirestore,
  limit,
  onSnapshot,
  persistentLocalCache,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  Unsubscribe,
  updateDoc,
  where,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  CreativeActivityItem,
  CreativeCadence,
  DynamicHabit,
  DynamicHabitAnchor,
  DynamicHabitStatus,
  LifeProfile,
  MedAnchorRef,
  MedDoseAnchor,
  MedicationFastingPolicy,
  MedicationItem,
  MemoryCategory,
  MemoryItem,
  PersistedChatMessage,
  PeriodicRitualStatus,
  PhoneBatteryTelemetry,
  PomodoroState,
  QuietModeType,
  SleepStrategy,
  SoundRepeatMap,
  SoundRepeatSetting,
  SurfaceTheme,
  TaskSoundCategory,
  TravelState,
  UiPrefs,
  WorkspaceSyncSignal,
} from '../types/dayrhythm';
import { DEFAULT_LIFE_PROFILE, DEFAULT_MEMORIES } from '../engines/lifeRhythmEngine';
import { DEFAULT_SOUND_REPEATS } from '../engines/audioEngine';

import { DEFAULT_TZ, getDateIsoInTimeZone } from '../engines/prayerEngine';
import { allowedMedAnchorEdges } from '../engines/rhythm/medAnchorEdge';
import { DOSE_LOG_DAYS, materializeDoseLog } from '../engines/rhythm/medDayContext';
import { addDaysIso } from '../engines/schedule/travelPause';
import { clampInt, sanitizeWeekdayList } from './fieldSanitizers';
import { DATE_KEY_RE, TIME_24_RE, sanitizeIdToken } from './sanitizeShared';
import { medicationSafetyFields } from '../utils/waveOneSyncFields';

export function sanitizeMedicationId(rawId: string): string {
  return sanitizeIdToken(rawId, 'med');
}

function sanitizeTimesList(raw: unknown, fallbackSingle?: string): string[] {
  const out: string[] = [];
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const s = String(item ?? '').trim();
      if (TIME_24_RE.test(s) && !out.includes(s)) {
        out.push(s);
      }
      if (out.length >= 6) break;
    }
  }
  if (out.length === 0 && fallbackSingle && TIME_24_RE.test(fallbackSingle)) {
    out.push(fallbackSingle);
  }
  return out;
}

function sanitizeDoseKeysList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  for (const item of raw) {
    const s = String(item ?? '').trim().slice(0, 16);
    if (s.length >= 1 && !out.includes(s)) out.push(s);
    if (out.length >= 6) break;
  }
  return out;
}

const DOSE_ENTRY_RE = /^(?:\d{1,2}:\d{2}|day)~?$/;

function sanitizeDoseLog(raw: unknown, entryPattern = DOSE_ENTRY_RE): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [date, list] of Object.entries(raw as Record<string, unknown>)) {
    if (!DATE_KEY_RE.test(date) || !Array.isArray(list)) continue;
    const entries = Array.from(new Set(list.map(String).filter((e) => entryPattern.test(e)))).slice(0, 12);
    if (entries.length > 0) out[date] = entries;
  }
  return out;
}

const MED_ANCHOR_REFS: readonly MedAnchorRef[] = ['fajr', 'dhuhr', 'asr', 'maghrib', 'isha', 'wake', 'sleep'];

export function sanitizeDoseAnchors(raw: unknown, times24?: readonly string[]): Record<string, MedDoseAnchor> | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const out: Record<string, MedDoseAnchor> = {};
  const entries: [string, unknown][] = Object.entries(raw);
  for (const [key, value] of entries) {
    const validKey = TIME_24_RE.test(key) && key < '24:00' && (!times24 || times24.includes(key));
    if (!validKey || !value || typeof value !== 'object') continue;
    const ref = 'ref' in value ? value.ref : undefined;
    const edge = 'edge' in value ? value.edge : undefined;
    const offsetMin = 'offsetMin' in value ? value.offsetMin : undefined;
    const safeRef = MED_ANCHOR_REFS.find((r) => r === ref);
    if (!safeRef) continue;
    const safeEdge = allowedMedAnchorEdges(safeRef).find((e) => e === edge);
    if (!safeEdge || typeof offsetMin !== 'number' || !Number.isFinite(offsetMin)) continue;
    out[key] = { ref: safeRef, edge: safeEdge, offsetMin: clampInt(Math.round(offsetMin / 5) * 5, 0, 120, 0) };
  }
  return Object.keys(out).length > 0 ? out : undefined;
}

export function sanitizeMedicationSize(raw: unknown, max: 100 | 500): number | undefined {
  return typeof raw === 'number' && Number.isFinite(raw) ? clampInt(raw, 1, max, 1) : undefined;
}

const VALID_MED_FASTING_POLICIES: readonly MedicationFastingPolicy[] = [
  'auto-nearest',
  'before-fajr',
  'after-maghrib',
  'skip',
  'unchanged',
];

export function sanitizeMedicationFastingPolicy(raw: unknown): MedicationFastingPolicy {
  return VALID_MED_FASTING_POLICIES.includes(raw as MedicationFastingPolicy)
    ? (raw as MedicationFastingPolicy)
    : 'auto-nearest';
}

export function sanitizeMedicationItem(raw: Partial<MedicationItem> | null | undefined, previous?: MedicationItem): MedicationItem {
  const src: Partial<MedicationItem> & { editedAtMs?: number } = raw && typeof raw === 'object' ? raw : {};
  const id = sanitizeMedicationId(src.id || `med_${Date.now().toString(36)}`);
  const name = String(src.name ?? '').trim().slice(0, 80) || 'علاج / مكمل';
  const rawTime = String(src.time24 ?? '').trim();
  const safeSingle = TIME_24_RE.test(rawTime) ? rawTime : '';
  const times24 = sanitizeTimesList(src.times24, safeSingle);
  const time24 = times24[0] ?? safeSingle;
  const daysOfWeek = sanitizeWeekdayList(src.daysOfWeek, []);
  const fastingPolicy = sanitizeMedicationFastingPolicy(src.fastingPolicy);
  const takenDosesToday = sanitizeDoseKeysList(src.takenDosesToday);
  const doseNote = String(src.doseNote ?? '').trim().slice(0, 120);
  const rawDateKey = String(src.takenDateKey ?? '').trim();
  const takenDateKey = DATE_KEY_RE.test(rawDateKey) ? rawDateKey : '';
  const calendarEventId = String(src.calendarEventId ?? '').trim().slice(0, 128);
  const rawCourseEnd = String(src.courseEndDate ?? '').trim();
  const courseEndDate = DATE_KEY_RE.test(rawCourseEnd) ? rawCourseEnd : '';
  const remainingDoses =
    typeof src.remainingDoses === 'number' && Number.isFinite(src.remainingDoses)
      ? clampInt(src.remainingDoses, -1, 500, -1)
      : -1;
  const totalDoses =
    typeof src.totalDoses === 'number' && Number.isFinite(src.totalDoses)
      ? clampInt(src.totalDoses, -1, 500, -1)
      : -1;
  const refillAlertDays = clampInt(src.refillAlertDays, 1, 14, 3);
  const takenDatesSet = new Set<string>();
  if (Array.isArray(src.takenDates)) {
    for (const d of src.takenDates) {
      const s = String(d ?? '').trim();
      if (DATE_KEY_RE.test(s)) {
        takenDatesSet.add(s);
      }
    }
  }
  // Rolling window of Cairo dates. Today's partial log (takenDateKey) is not a full day.
  const todayIso = getDateIsoInTimeZone(DEFAULT_TZ);
  const cutoffIso = addDaysIso(todayIso, -(DOSE_LOG_DAYS - 1));
  if (takenDateKey && (times24.length <= 1 || times24.every((t) => takenDosesToday.includes(t)))) {
    takenDatesSet.add(takenDateKey);
  }
  const takenDates = Array.from(takenDatesSet)
    .filter((d) => d >= cutoffIso)
    .sort()
    .slice(-DOSE_LOG_DAYS);
  const packSize = clampInt(src.packSize, 0, 500, 0);
  const stripSize =
    typeof src.stripSize === 'number' && Number.isFinite(src.stripSize) && src.stripSize >= 0.5
      ? clampInt(src.stripSize, 1, 100, 1)
      : 0;
  const doseAnchors = sanitizeDoseAnchors(src.doseAnchors, times24);
  const courseEndSource = courseEndDate && (src.courseEndSource === 'user' || src.courseEndSource === 'gemini') ? src.courseEndSource : undefined;
  const createdDate = DATE_KEY_RE.test(String(src.createdDate ?? '')) ? src.createdDate : undefined;
  const createdMinute = typeof src.createdMinute === 'number' && Number.isFinite(src.createdMinute) && src.createdMinute >= 0 && src.createdMinute < 1440 ? Math.round(src.createdMinute) : undefined;
  const editedAtMs = typeof src.editedAtMs === 'number' && Number.isFinite(src.editedAtMs) && src.editedAtMs > 0 ? src.editedAtMs : undefined;
  const item = {
    ...(previous && medicationSafetyFields(previous)),
    ...medicationSafetyFields(src),
    id,
    name,
    time24,
    times24,
    daysOfWeek,
    fastingPolicy,
    takenDosesToday,
    doseNote,
    takenDateKey,
    calendarEventId,
    courseEndDate,
    remainingDoses,
    totalDoses,
    refillAlertDays,
    takenDates,
    doseLog: sanitizeDoseLog(src.doseLog),
    ...(src.skippedDoseLog ? { skippedDoseLog: sanitizeDoseLog(src.skippedDoseLog, /^(?:\d{1,2}:\d{2}|day)$/) } : {}),
    ...(packSize > 0 ? { packSize } : {}),
    ...(stripSize > 0 ? { stripSize } : {}),
    ...(doseAnchors ? { doseAnchors } : {}),
    ...(courseEndSource ? { courseEndSource } : {}),
    ...(createdDate ? { createdDate } : {}),
    ...(createdMinute !== undefined ? { createdMinute } : {}),
    ...(editedAtMs ? { editedAtMs } : {}),
  } as MedicationItem;
  return { ...item, doseLog: materializeDoseLog(item, todayIso) };
}

